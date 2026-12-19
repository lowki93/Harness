import { randomBytes } from "node:crypto"

import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import { noNotifier, type Notifier } from "../../shared/notifier"
import type { PasskeyAuthenticationResponse, PasskeyVerifier } from "../../shared/passkey-verifier"
import { backupCodeSignInEmail, secondFactorCodeEmail } from "../domain/second-factor"
import { MAX_CODE_ATTEMPTS, codeMatches, generateCode, hashSecret } from "../domain/verification"
import type { PasskeyRepository } from "../repositories/passkey-repository"
import type { SecondFactorRepository } from "../repositories/second-factor-repository"
import type { UserRepository } from "../repositories/user-repository"
import type { SessionService } from "./session-service"
import type { VerificationService } from "./verification-service"

export interface SecondFactorServiceDependencies {
  readonly users: UserRepository
  readonly passkeys: PasskeyRepository
  readonly steps: SecondFactorRepository
  readonly verifier: PasskeyVerifier
  readonly sessionService: SessionService
  // Its per-address send cap is shared with the verification and email-change codes.
  readonly verification: VerificationService
  readonly mailer: Mailer
  readonly now: () => Date
  // The web origin: its hostname is the RP ID and its origin the expected origin (D30).
  readonly appBaseUrl: string
  readonly notifier?: Notifier
}

const expired = { ok: false, code: "code_expired" } as const

// The second factor of a log in (D14, D15, D20, D26): a passkey assertion, an emailed code or a handoff exchange is what
// opens the session. Every outcome is logged by User id and reason only: never a token, code, challenge or credential.
export const createSecondFactorService = ({
  users,
  passkeys,
  steps,
  verifier,
  sessionService,
  verification,
  mailer,
  now,
  appBaseUrl,
  notifier = noNotifier,
}: SecondFactorServiceDependencies) => {
  const { hostname: rpId, origin } = new URL(appBaseUrl)

  // Spends the step (one winner), then opens the session bound to the password the step was issued for and tells the
  // new sign-in. `backupCode` adds the notice that an emailed code, not a passkey, opened it (D20).
  const complete = async (
    consumed: { readonly userId: string; readonly passwordHash: string } | undefined,
    deviceLabel: string | null,
    method: "passkey" | "email_code" | "handoff",
  ) => {
    if (consumed === undefined) return expired
    const user = await users.findById(consumed.userId)
    const opened = user === undefined ? undefined : await sessionService.open(consumed.userId, consumed.passwordHash, deviceLabel)
    if (user === undefined || opened === undefined) {
      // The password changed after the step was spent: nothing is opened.
      logInfo("second_factor_failed", { user_id: consumed.userId, method, reason: "password_changed" })
      return expired
    }
    logInfo("second_factor_succeeded", { user_id: user.id, method })
    await notifier.newSignIn({ userId: user.id, email: user.email, sessionId: opened.sessionId, deviceLabel, at: now() })
    if (method === "email_code") {
      void mailer.send(backupCodeSignInEmail({ to: user.email, deviceLabel, signedInAt: now() }))
    }
    return { ok: true, status: "signed_in", token: opened.token, email: user.email } as const
  }

  return {
    // The passkeys the User may answer with; the challenge is stored on the step for the assertion (D15, D25).
    passkeyOptions: async ({ secondFactorToken }: { readonly secondFactorToken: string }) => {
      const tokenHash = hashSecret(secondFactorToken)
      const step = await steps.findLive(tokenHash, now())
      if (step === undefined) return expired
      const owned = await passkeys.listByUserId(step.userId)
      const options = await verifier.authenticationOptions({
        rpId,
        allow: owned.map(({ credentialId, transports }) => ({ id: credentialId, transports: [...transports] })),
      })
      if ((await steps.setChallenge({ tokenHash, challenge: options.challenge, now: now() })) === undefined) return expired
      return { ok: true, options } as const
    },

    // A verified assertion opens the session, or with `handoff` answers the one-time code the app exchanges for it (D26).
    // A rejected one keeps the step, but its challenge is spent: options must be fetched again (D15).
    passkey: async ({
      secondFactorToken,
      response,
      handoff = false,
      deviceLabel = null,
    }: {
      readonly secondFactorToken: string
      readonly response: PasskeyAuthenticationResponse
      readonly handoff?: boolean | undefined
      readonly deviceLabel?: string | null
    }) => {
      const tokenHash = hashSecret(secondFactorToken)
      const step = await steps.takeChallenge(tokenHash, now())
      if (step === undefined) return expired
      const rejected = (reason: string) => {
        logInfo("second_factor_failed", { user_id: step.userId, method: "passkey", reason })
        return { ok: false, code: "passkey_rejected" } as const
      }
      if (step.challenge === null) return rejected("no_challenge")
      const passkey = (await passkeys.listByUserId(step.userId)).find((owned) => owned.credentialId === response.id)
      if (passkey === undefined) return rejected("unknown_credential")
      const verified = await verifier.verifyAuthentication({
        response,
        challenge: step.challenge,
        origin,
        rpId,
        credential: {
          credentialId: passkey.credentialId,
          publicKey: passkey.publicKey,
          counter: passkey.counter,
          transports: passkey.transports,
        },
      })
      if (verified === undefined) return rejected("assertion")
      await passkeys.recordUse({ passkeyId: passkey.id, counter: verified.counter, now: now() })
      if (!handoff) return complete(await steps.consume({ tokenHash, now: now() }), deviceLabel, "passkey")
      const handoffCode = randomBytes(32).toString("base64url")
      if (!(await steps.setHandoffCode({ tokenHash, handoffCodeHash: hashSecret(handoffCode), now: now() }))) return expired
      logInfo("second_factor_handoff_issued", { user_id: step.userId })
      return { ok: true, status: "handoff", handoffCode } as const
    },

    // The app swaps the handoff code and the token it held for its own session (D26): the code alone is useless.
    handoff: async ({
      secondFactorToken,
      handoffCode,
      deviceLabel = null,
    }: {
      readonly secondFactorToken: string
      readonly handoffCode: string
      readonly deviceLabel?: string | null
    }) =>
      complete(
        await steps.consume({ tokenHash: hashSecret(secondFactorToken), now: now(), handoffCodeHash: hashSecret(handoffCode) }),
        deviceLabel,
        "handoff",
      ),

    // Emails a fresh code that stands in for the passkey (D20), replacing any earlier one. Attempts are kept, so the five wrong codes are counted per step.
    sendEmailCode: async ({ secondFactorToken }: { readonly secondFactorToken: string }) => {
      const tokenHash = hashSecret(secondFactorToken)
      const step = await steps.findLive(tokenHash, now())
      if (step === undefined) return expired
      const user = await users.findById(step.userId)
      if (user === undefined) return expired
      // Reserve the send first: a refused one must leave the earlier code and the attempts alone.
      if (!verification.reserveSend(user.email)) return { ok: false, code: "too_many_attempts" } as const
      const code = generateCode()
      if ((await steps.setCode({ tokenHash, codeHash: hashSecret(code), now: now() })) === undefined) return expired
      void mailer.send(secondFactorCodeEmail({ to: user.email, code }))
      logInfo("second_factor_code_sent", { user_id: user.id })
      return { ok: true } as const
    },

    // The attempt is counted before the comparison, so parallel guesses share the cap. The fifth wrong code ends the
    // step (AC10); the right one is spent atomically, so only one request opens a session.
    verifyEmailCode: async ({
      secondFactorToken,
      code,
      deviceLabel = null,
    }: {
      readonly secondFactorToken: string
      readonly code: string
      readonly deviceLabel?: string | null
    }) => {
      const tokenHash = hashSecret(secondFactorToken)
      const step = await steps.consumeAttempt(tokenHash, now())
      if (step === undefined) return expired
      if (step.codeHash === null || !codeMatches(code, step.codeHash)) {
        logInfo("second_factor_failed", { user_id: step.userId, method: "email_code", reason: "incorrect" })
        if (step.attempts >= MAX_CODE_ATTEMPTS) {
          await steps.delete(step.userId)
          return expired
        }
        return { ok: false, code: "incorrect_code" } as const
      }
      return complete(await steps.consume({ tokenHash, now: now(), codeHash: step.codeHash }), deviceLabel, "email_code")
    },
  }
}

export type SecondFactorService = ReturnType<typeof createSecondFactorService>
