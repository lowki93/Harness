import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import type { PasskeyRegistrationResponse, PasskeyVerifier } from "../../shared/passkey-verifier"
import {
  MAX_PASSKEYS,
  REGISTRATION_LIFETIME_MS,
  passkeyAddedEmail,
  passkeyRemovedEmail,
} from "../domain/passkey"
import type { AuthenticatedSession } from "../domain/session"
import type { PasskeyRegistrationRepository } from "../repositories/passkey-registration-repository"
import type { PasskeyRepository } from "../repositories/passkey-repository"
import type { PasswordCheck } from "./password-check"

const RP_NAME = "Harness"

export interface PasskeyServiceDependencies {
  readonly passkeys: PasskeyRepository
  readonly registrations: PasskeyRegistrationRepository
  readonly verifier: PasskeyVerifier
  readonly passwordCheck: PasswordCheck
  readonly mailer: Mailer
  readonly now: () => Date
  // The web origin: its hostname is the RP ID and its origin the expected origin (D30).
  readonly appBaseUrl: string
}

export const createPasskeyService = ({
  passkeys,
  registrations,
  verifier,
  passwordCheck,
  mailer,
  now,
  appBaseUrl,
}: PasskeyServiceDependencies) => {
  const { hostname: rpId, origin } = new URL(appBaseUrl)

  return {
    // The User's passkeys and the cap, so clients need no hard-coded limit.
    list: async (session: AuthenticatedSession) => ({
      passkeys: await passkeys.listByUserId(session.userId),
      limit: MAX_PASSKEYS,
    }),

    // First step of adding a passkey (D11): the current password behind the shared throttle, then creation options whose
    // challenge is stored for the save (D25). The cap is checked here and again at save (D22).
    registrationOptions: async ({
      session,
      currentPassword,
    }: {
      readonly session: AuthenticatedSession
      readonly currentPassword: string
    }) => {
      return passwordCheck(session.userId, currentPassword, async (user, attempt) => {
        attempt.succeed()
        const existing = await passkeys.listByUserId(user.id)
        if (existing.length >= MAX_PASSKEYS) return { ok: false, code: "passkey_limit_reached" } as const
        const options = await verifier.registrationOptions({
          rpId,
          rpName: RP_NAME,
          userId: user.id,
          userName: user.email,
          existing: existing.map(({ credentialId, transports }) => ({ id: credentialId, transports: [...transports] })),
        })
        await registrations.save({
          userId: user.id,
          challenge: options.challenge,
          expiresAt: new Date(now().getTime() + REGISTRATION_LIFETIME_MS),
        })
        return { ok: true, options } as const
      })
    },

    // Second step: the challenge is taken (it works once), the response must verify against it, then the passkey is saved
    // and the notice started without awaiting it (D13). Other sessions stay open (D17).
    register: async ({
      session,
      name,
      response,
    }: {
      readonly session: AuthenticatedSession
      readonly name: string
      readonly response: PasskeyRegistrationResponse
    }) => {
      if ((await passkeys.listByUserId(session.userId)).length >= MAX_PASSKEYS) {
        return { ok: false, code: "passkey_limit_reached" } as const
      }
      const challenge = await registrations.consume(session.userId, now())
      if (challenge === undefined) {
        logInfo("passkey_registration_failed", { user_id: session.userId, reason: "expired" })
        return { ok: false, code: "code_expired" } as const
      }
      const credential = await verifier.verifyRegistration({ response, challenge, origin, rpId })
      if (credential === undefined) {
        logInfo("passkey_registration_failed", { user_id: session.userId, reason: "rejected" })
        return { ok: false, code: "passkey_rejected" } as const
      }
      const passkey = await passkeys.create({ ...credential, userId: session.userId, name, now: now() })
      if (passkey === "credential_taken") {
        logInfo("passkey_registration_failed", { user_id: session.userId, reason: "credential_taken" })
        return { ok: false, code: "passkey_rejected" } as const
      }
      void mailer.send(passkeyAddedEmail({ to: session.email, passkeyName: passkey.name, addedAt: now() }))
      logInfo("passkey_added", { user_id: session.userId })
      return { ok: true, passkey } as const
    },

    // Removing needs the current password too (D11). An unknown or foreign id removes nothing and says nothing (precedent:
    // revoking a session). Removing the last passkey is what turns 2FA off: the list is the setting.
    remove: async ({
      session,
      passkeyId,
      currentPassword,
    }: {
      readonly session: AuthenticatedSession
      readonly passkeyId: string
      readonly currentPassword: string
    }) => {
      return passwordCheck(session.userId, currentPassword, async (user, attempt) => {
        attempt.succeed()
        const removed = await passkeys.deleteForUser(user.id, passkeyId)
        if (removed !== undefined) {
          void mailer.send(passkeyRemovedEmail({ to: user.email, passkeyName: removed.name, removedAt: now() }))
          logInfo("passkey_removed", { user_id: user.id })
        }
        return { ok: true } as const
      })
    },
  }
}

export type PasskeyService = ReturnType<typeof createPasskeyService>
