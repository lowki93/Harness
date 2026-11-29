import { logInfo } from "../../shared/log"
import type { AuthenticatedSession } from "../domain/session"
import type { User } from "../domain/user"
import type { UserRepository } from "../repositories/user-repository"
import type { SessionService } from "./session-service"
import { createSignUpThrottle } from "./throttle"

export interface UserServiceDependencies {
  readonly users: UserRepository
  readonly sessionService: SessionService
  readonly now: () => Date
}

const normaliseEmail = (email: string) => email.trim().toLowerCase()

export const createUserService = ({ users, sessionService, now }: UserServiceDependencies) => {
  const signUpThrottle = createSignUpThrottle(now)

  return {
    // `source` is the connection IP the sign-up throttle keys on (ADR 0012).
    signUp: async ({ email, password, source }: { email: string; password: string; source: string }) => {
      if (signUpThrottle.isBlocked(source)) {
        logInfo("auth_throttled", { action: "sign_up" })
        return { ok: false, code: "too_many_attempts" } as const
      }
      signUpThrottle.record(source)
      const passwordHash = await Bun.password.hash(password, "argon2id")
      const user = await users.create({ email: normaliseEmail(email), passwordHash, now: now() })
      if (user === "email_taken") return { ok: false, code: "email_taken" } as const
      const token = await sessionService.open(user.id)
      logInfo("auth_sign_up", { user_id: user.id })
      return { ok: true, token, email: user.email } as const
    },

    currentUser: (session: AuthenticatedSession): User => ({ id: session.userId, email: session.email }),
  }
}

export type UserService = ReturnType<typeof createUserService>
