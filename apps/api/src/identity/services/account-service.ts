import { logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import { passwordChangedEmail } from "../domain/account"
import type { AuthenticatedSession } from "../domain/session"
import type { SessionRepository } from "../repositories/session-repository"
import type { UserRepository } from "../repositories/user-repository"
import { createPasswordCheckThrottle } from "./throttle"

export interface AccountServiceDependencies {
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly mailer: Mailer
  readonly now: () => Date
}

export const createAccountService = ({ users, sessions, mailer, now }: AccountServiceDependencies) => {
  const passwordCheckThrottle = createPasswordCheckThrottle(now)

  return {
    // Checks the current password behind the per-User throttle, then replaces it, revokes the other sessions and
    // starts the notice without awaiting it (D10, D20). The caller keeps its session.
    changePassword: async ({
      session,
      currentPassword,
      newPassword,
    }: {
      readonly session: AuthenticatedSession
      readonly currentPassword: string
      readonly newPassword: string
    }) => {
      // The ticket reserves a slot before the first await, so parallel guesses cannot slip past the limit.
      const attempt = passwordCheckThrottle.acquire(session.userId)
      if (attempt === undefined) {
        logInfo("auth_throttled", { action: "password_check" })
        return { ok: false, code: "too_many_attempts" } as const
      }
      try {
        const user = await users.findById(session.userId)
        if (user === undefined || !(await Bun.password.verify(currentPassword, user.passwordHash))) {
          attempt.fail()
          return { ok: false, code: "incorrect_password" } as const
        }
        const newHash = await Bun.password.hash(newPassword, "argon2id")
        const updated = await users.updatePassword({ id: user.id, currentHash: user.passwordHash, newHash })
        if (!updated) {
          // The password changed under us (D25): not a wrong guess, so it counts for nothing.
          attempt.cancel()
          return { ok: false, code: "incorrect_password" } as const
        }
        attempt.succeed()
        await sessions.deleteOthers(user.id, session.sessionId)
        void mailer.send(passwordChangedEmail({ to: user.email, changedAt: now() }))
        logInfo("account_password_changed", { user_id: user.id })
        return { ok: true } as const
      } catch (error) {
        // A failure of ours (repository down) is not a wrong guess: do not count it.
        attempt.cancel()
        throw error
      }
    },
  }
}

export type AccountService = ReturnType<typeof createAccountService>
