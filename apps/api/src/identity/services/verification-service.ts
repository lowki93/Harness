import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import {
  CODE_LIFETIME_MS,
  codeMatches,
  generateCode,
  generateVerificationToken,
  hashSecret,
  verificationEmail,
} from "../domain/verification"
import type { EmailVerificationRepository } from "../repositories/email-verification-repository"
import type { UserRepository } from "../repositories/user-repository"
import type { createVerificationSendThrottle } from "./throttle"

export interface VerificationServiceDependencies {
  readonly users: UserRepository
  readonly verifications: EmailVerificationRepository
  readonly mailer: Mailer
  readonly now: () => Date
  // Public web origin the code link points to (D29).
  readonly appBaseUrl: string
  // One send cap per address, shared with the email change (D23).
  readonly sendThrottle: ReturnType<typeof createVerificationSendThrottle>
}

export const createVerificationService = ({
  users,
  verifications,
  mailer,
  now,
  appBaseUrl,
  sendThrottle,
}: VerificationServiceDependencies) => {

  // Starts the send without awaiting it (D20): the mailer never throws and logs its own failures.
  const sendCode = (user: { readonly id: string; readonly email: string }, code: string) => {
    void mailer.send(verificationEmail({ to: user.email, code, appBaseUrl }))
    logInfo("auth_verification_sent", { user_id: user.id })
  }

  const newExpiry = () => new Date(now().getTime() + CODE_LIFETIME_MS)

  // Counts one send for this email against the hourly cap (D21); false when the cap is reached.
  const reserveSend = (email: string) => {
    if (sendThrottle.isBlocked(email)) {
      logInfo("auth_throttled", { action: "verification_send" })
      return false
    }
    sendThrottle.record(email)
    return true
  }

  return {
    reserveSend,

    // Voids the pending token and code of a user, so the earlier ones answer unauthenticated (AC14).
    cancelPending: (userId: string) => verifications.delete(userId),

    // A new token and code replace the row of the user, voiding the earlier ones, and are bound to the password the
    // caller read: if that password was replaced meanwhile, the row is not written and the token is stale. Returns
    // the token.
    issue: async (user: { readonly id: string; readonly email: string; readonly passwordHash: string }) => {
      const verificationToken = generateVerificationToken()
      const code = generateCode()
      await verifications.save({
        userId: user.id,
        tokenHash: hashSecret(verificationToken),
        codeHash: hashSecret(code),
        passwordHash: user.passwordHash,
        expiresAt: newExpiry(),
      })
      sendCode(user, code)
      return verificationToken
    },

    // Keeps the token and replaces the code in place. A token that is gone or stale answers unauthenticated and
    // sends nothing; resend never creates a row.
    resend: async (verificationToken: string) => {
      const tokenHash = hashSecret(verificationToken)
      const row = await verifications.findByTokenHash(tokenHash)
      const user = row === undefined ? undefined : await users.findById(row.userId)
      if (user === undefined) return { ok: false, code: "unauthenticated" } as const
      if (!reserveSend(user.email)) return { ok: false, code: "too_many_attempts" } as const
      const code = generateCode()
      const replaced = await verifications.replaceCode({ tokenHash, codeHash: hashSecret(code), expiresAt: newExpiry() })
      if (replaced === undefined) return { ok: false, code: "unauthenticated" } as const
      sendCode(user, code)
      return { ok: true } as const
    },

    // Checks the code and marks the user verified; the caller opens the session. The attempt is reserved before the
    // comparison and the row is consumed atomically, so parallel requests cannot bypass the cap or both succeed.
    verify: async ({ verificationToken, code }: { readonly verificationToken: string; readonly code: string }) => {
      const tokenHash = hashSecret(verificationToken)
      const reservation = await verifications.consumeAttempt(tokenHash, now())
      if (reservation.status === "unknown") return { ok: false, code: "unauthenticated" } as const
      if (reservation.status === "unusable") {
        logInfo("auth_verification_failed", { user_id: reservation.userId, reason: "expired" })
        return { ok: false, code: "code_expired" } as const
      }
      const { verification } = reservation
      if (!codeMatches(code, verification.codeHash)) {
        logInfo("auth_verification_failed", { user_id: verification.userId, reason: "incorrect" })
        return { ok: false, code: "incorrect_code" } as const
      }
      const user = await verifications.consumeAndVerify({ tokenHash, codeHash: verification.codeHash, now: now() })
      if (user === undefined) return { ok: false, code: "unauthenticated" } as const
      logInfo("auth_verification_succeeded", { user_id: user.userId })
      return { ok: true, userId: user.userId, email: user.email, passwordHash: user.passwordHash } as const
    },
  }
}

export type VerificationService = ReturnType<typeof createVerificationService>
