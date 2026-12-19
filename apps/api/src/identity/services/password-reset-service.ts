import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import { noNotifier, type Notifier } from "../../shared/notifier"
import { closeProfileStreams, type ProfileEvents, noProfileEvents } from "../../shared/profile-events"
import { hashPassword } from "../../shared/password"
import { passwordChangedEmail } from "../domain/account"
import { passwordResetEmail } from "../domain/password-reset"
import {
  CODE_LIFETIME_MS,
  codeMatches,
  generateCode,
  generateVerificationToken,
  hashSecret,
} from "../domain/verification"
import type { PasskeyRepository } from "../repositories/passkey-repository"
import type { PasswordResetRepository } from "../repositories/password-reset-repository"
import type { UserRepository } from "../repositories/user-repository"
import { createResetConfirmThrottle, createResetRequestThrottle, createResetWrongCodeThrottle } from "./throttle"
import type { SessionService } from "./session-service"
import type { VerificationService } from "./verification-service"

export interface PasswordResetServiceDependencies {
  readonly users: UserRepository
  // A User with passkeys gets no session from a reset (D27).
  readonly passkeys: PasskeyRepository
  readonly resets: PasswordResetRepository
  readonly sessionService: SessionService
  readonly verification: VerificationService
  readonly mailer: Mailer
  readonly now: () => Date
  readonly appBaseUrl: string
  readonly profileEvents?: ProfileEvents
  readonly notifier?: Notifier
}

const userIdOf = (
  reservation:
    | { readonly status: "reserved"; readonly reset: { readonly userId: string } }
    | { readonly status: "unusable"; readonly userId: string },
) => (reservation.status === "reserved" ? reservation.reset.userId : reservation.userId)

export const createPasswordResetService = ({
  users,
  passkeys,
  resets,
  sessionService,
  verification,
  mailer,
  now,
  appBaseUrl,
  profileEvents = noProfileEvents,
  notifier = noNotifier,
}: PasswordResetServiceDependencies) => {
  // D23: per connection IP, and per User for wrong codes across tokens. Reset-only, so they never mix with log-in.
  const requestThrottle = createResetRequestThrottle(now)
  const confirmThrottle = createResetConfirmThrottle(now)
  const wrongCodeThrottle = createResetWrongCodeThrottle(now)

  return {
    // Always answers with a token of the same shape (D16): an unknown email gets a random one that is never stored, so
    // it can never be confirmed. The send cap counts unknown emails too. A known user's earlier reset code and active
    // verification code are voided (D13).
    request: async ({ email, source }: { readonly email: string; readonly source: string }) => {
      if (requestThrottle.isBlocked(source)) {
        logInfo("auth_throttled", { action: "password_reset_request" })
        return { ok: false, code: "too_many_attempts" } as const
      }
      requestThrottle.record(source)
      if (!verification.reserveSend(email)) return { ok: false, code: "too_many_attempts" } as const
      const resetToken = generateVerificationToken()
      const user = await users.findByEmail(email)
      if (user === undefined) return { ok: true, resetToken } as const
      const code = generateCode()
      await verification.cancelPending(user.id)
      await resets.save({
        userId: user.id,
        tokenHash: hashSecret(resetToken),
        codeHash: hashSecret(code),
        expiresAt: new Date(now().getTime() + CODE_LIFETIME_MS),
      })
      // Started without awaiting (D20): the mailer never throws and logs its own failures.
      void mailer.send(passwordResetEmail({ to: user.email, code, appBaseUrl }))
      logInfo("auth_password_reset_requested", { user_id: user.id })
      return { ok: true, resetToken } as const
    },

    // The attempt is reserved before the comparison and the row is consumed atomically, so parallel requests cannot
    // bypass the cap or both succeed. An unknown token answers incorrect_code (D17).
    confirm: async ({
      resetToken,
      code,
      newPassword,
      source,
      deviceLabel = null,
    }: {
      readonly resetToken: string
      readonly code: string
      readonly newPassword: string
      readonly source: string
      readonly deviceLabel?: string | null
    }) => {
      if (confirmThrottle.isBlocked(source)) {
        logInfo("auth_throttled", { action: "password_reset_confirm" })
        return { ok: false, code: "too_many_attempts" } as const
      }
      confirmThrottle.record(source)
      const tokenHash = hashSecret(resetToken)
      const reservation = await resets.consumeAttempt(tokenHash, now())
      if (reservation.status === "unknown") return { ok: false, code: "incorrect_code" } as const
      // After 10 wrong codes in an hour across tokens the User is locked out of confirm until the window passes.
      if (wrongCodeThrottle.isBlocked(userIdOf(reservation))) {
        logInfo("auth_throttled", { action: "password_reset_confirm", user_id: userIdOf(reservation) })
        return { ok: false, code: "too_many_attempts" } as const
      }
      if (reservation.status === "unusable") {
        logInfo("auth_password_reset_failed", { user_id: reservation.userId, reason: "expired" })
        return { ok: false, code: "code_expired" } as const
      }
      const { reset } = reservation
      if (!codeMatches(code, reset.codeHash)) {
        wrongCodeThrottle.record(reset.userId)
        logInfo("auth_password_reset_failed", { user_id: reset.userId, reason: "incorrect" })
        return { ok: false, code: "incorrect_code" } as const
      }
      const newPasswordHash = await hashPassword(newPassword)
      const user = await resets.consume({ tokenHash, codeHash: reset.codeHash, newPasswordHash, now: now() })
      if (user === undefined) return { ok: false, code: "incorrect_code" } as const
      // The reset ended every earlier session (D20); the session opened below has no stream yet.
      await closeProfileStreams(profileEvents, user.userId, { kind: "all" })
      // A User with passkeys must pass the second factor to get a session, so a reset opens none (D27, AC16).
      const secondFactor = (await passkeys.listByUserId(user.userId)).length > 0
      const opened = secondFactor ? undefined : await sessionService.open(user.userId, newPasswordHash, deviceLabel)
      // The password was replaced again between the reset and the session: nothing is opened.
      if (!secondFactor && opened === undefined) return { ok: false, code: "incorrect_code" } as const
      sessionService.forget(user.email)
      void mailer.send(passwordChangedEmail({ to: user.email, changedAt: now() }))
      logInfo("auth_password_reset_succeeded", { user_id: user.userId, second_factor: String(secondFactor) })
      if (opened === undefined) return { ok: true, status: "password_changed", email: user.email } as const
      await notifier.newSignIn({ userId: user.userId, email: user.email, sessionId: opened.sessionId, deviceLabel, at: now() })
      return { ok: true, status: "signed_in", token: opened.token, email: user.email } as const
    },
  }
}

export type PasswordResetService = ReturnType<typeof createPasswordResetService>
