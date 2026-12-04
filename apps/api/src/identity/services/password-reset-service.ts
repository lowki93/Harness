import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import { passwordChangedEmail } from "../domain/account"
import { passwordResetEmail } from "../domain/password-reset"
import {
  CODE_LIFETIME_MS,
  codeMatches,
  generateCode,
  generateVerificationToken,
  hashSecret,
} from "../domain/verification"
import type { PasswordResetRepository } from "../repositories/password-reset-repository"
import type { UserRepository } from "../repositories/user-repository"
import type { SessionService } from "./session-service"
import type { VerificationService } from "./verification-service"

export interface PasswordResetServiceDependencies {
  readonly users: UserRepository
  readonly resets: PasswordResetRepository
  readonly sessionService: SessionService
  readonly verification: VerificationService
  readonly mailer: Mailer
  readonly now: () => Date
}

export const createPasswordResetService = ({
  users,
  resets,
  sessionService,
  verification,
  mailer,
  now,
}: PasswordResetServiceDependencies) => ({
  // Always answers with a token of the same shape (D16): an unknown email gets a random one that is never stored, so
  // it can never be confirmed. The send cap counts unknown emails too. A known user's earlier reset code and active
  // verification code are voided (D13).
  request: async (email: string) => {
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
    void mailer.send(passwordResetEmail({ to: user.email, code }))
    logInfo("auth_password_reset_requested", { user_id: user.id })
    return { ok: true, resetToken } as const
  },

  // The attempt is reserved before the comparison and the row is consumed atomically, so parallel requests cannot
  // bypass the cap or both succeed. An unknown token answers incorrect_code (D17).
  confirm: async ({
    resetToken,
    code,
    newPassword,
  }: {
    readonly resetToken: string
    readonly code: string
    readonly newPassword: string
  }) => {
    const tokenHash = hashSecret(resetToken)
    const reservation = await resets.consumeAttempt(tokenHash, now())
    if (reservation.status === "unknown") return { ok: false, code: "incorrect_code" } as const
    if (reservation.status === "unusable") {
      logInfo("auth_password_reset_failed", { user_id: reservation.userId, reason: "expired" })
      return { ok: false, code: "code_expired" } as const
    }
    const { reset } = reservation
    if (!codeMatches(code, reset.codeHash)) {
      logInfo("auth_password_reset_failed", { user_id: reset.userId, reason: "incorrect" })
      return { ok: false, code: "incorrect_code" } as const
    }
    const newPasswordHash = await Bun.password.hash(newPassword, "argon2id")
    const user = await resets.consume({ tokenHash, codeHash: reset.codeHash, newPasswordHash, now: now() })
    if (user === undefined) return { ok: false, code: "incorrect_code" } as const
    const token = await sessionService.open(user.userId)
    sessionService.forget(user.email)
    void mailer.send(passwordChangedEmail({ to: user.email, changedAt: now() }))
    logInfo("auth_password_reset_succeeded", { user_id: user.userId })
    return { ok: true, token, email: user.email } as const
  },
})

export type PasswordResetService = ReturnType<typeof createPasswordResetService>
