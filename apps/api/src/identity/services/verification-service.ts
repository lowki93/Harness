import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import {
  CODE_LIFETIME_MS,
  codeMatches,
  generateCode,
  generateVerificationToken,
  hashSecret,
  isUsable,
  verificationEmail,
} from "../domain/verification"
import type { EmailVerificationRepository } from "../repositories/email-verification-repository"
import type { UserRepository } from "../repositories/user-repository"
import { createVerificationSendThrottle } from "./throttle"

export interface VerificationServiceDependencies {
  readonly users: UserRepository
  readonly verifications: EmailVerificationRepository
  readonly mailer: Mailer
  readonly now: () => Date
}

export const createVerificationService = ({ users, verifications, mailer, now }: VerificationServiceDependencies) => {
  const sendThrottle = createVerificationSendThrottle(now)

  // Starts the send without awaiting it (D20): the mailer never throws and logs its own failures.
  const sendCode = (user: { readonly id: string; readonly email: string }, code: string) => {
    void mailer.send(verificationEmail({ to: user.email, code }))
    logInfo("auth_verification_sent", { user_id: user.id })
  }

  const saveNewCode = async (userId: string, tokenHash: string) => {
    const code = generateCode()
    await verifications.save({
      userId,
      tokenHash,
      codeHash: hashSecret(code),
      expiresAt: new Date(now().getTime() + CODE_LIFETIME_MS),
    })
    return code
  }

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

    // A new token and code replace the row of the user, voiding the earlier ones. Returns the token.
    issue: async (user: { readonly id: string; readonly email: string }) => {
      const verificationToken = generateVerificationToken()
      const code = await saveNewCode(user.id, hashSecret(verificationToken))
      sendCode(user, code)
      return verificationToken
    },

    // Keeps the token and replaces the code.
    resend: async (verificationToken: string) => {
      const row = await verifications.findByTokenHash(hashSecret(verificationToken))
      const user = row === undefined ? undefined : await users.findById(row.userId)
      if (row === undefined || user === undefined) return { ok: false, code: "unauthenticated" } as const
      if (!reserveSend(user.email)) return { ok: false, code: "too_many_attempts" } as const
      sendCode(user, await saveNewCode(row.userId, row.tokenHash))
      return { ok: true } as const
    },

    // Checks the code and marks the user verified; the caller opens the session.
    verify: async ({ verificationToken, code }: { readonly verificationToken: string; readonly code: string }) => {
      const row = await verifications.findByTokenHash(hashSecret(verificationToken))
      if (row === undefined) return { ok: false, code: "unauthenticated" } as const
      if (!isUsable(row, now())) {
        logInfo("auth_verification_failed", { user_id: row.userId, reason: "expired" })
        return { ok: false, code: "code_expired" } as const
      }
      if (!codeMatches(code, row.codeHash)) {
        await verifications.recordFailedAttempt(row.userId)
        logInfo("auth_verification_failed", { user_id: row.userId, reason: "incorrect" })
        return { ok: false, code: "incorrect_code" } as const
      }
      const user = await users.findById(row.userId)
      if (user === undefined) return { ok: false, code: "unauthenticated" } as const
      await users.markVerified({ id: user.id, now: now() })
      await verifications.delete(user.id)
      logInfo("auth_verification_succeeded", { user_id: user.id })
      return { ok: true, userId: user.id, email: user.email } as const
    },
  }
}

export type VerificationService = ReturnType<typeof createVerificationService>
