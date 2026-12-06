import { logInfo } from "../../shared/log"
import { hashPassword } from "../../shared/password"
import { normaliseEmail } from "../domain/email"
import type { AuthenticatedSession } from "../domain/session"
import type { User, UserProfile } from "../domain/user"
import type { UserRepository } from "../repositories/user-repository"
import { createSignUpThrottle } from "./throttle"
import type { VerificationService } from "./verification-service"

export interface UserServiceDependencies {
  readonly users: UserRepository
  readonly verification: VerificationService
  readonly now: () => Date
}

export const createUserService = ({ users, verification, now }: UserServiceDependencies) => {
  const signUpThrottle = createSignUpThrottle(now)

  // An unverified holder keeps its id and gets the new password (D9); otherwise a new user is created. The pending
  // code is cancelled before the password changes, so an old code can no longer verify the account with the new
  // password; "email_taken" when the holder got verified meanwhile.
  const signUpUser = async (existing: User | undefined, email: string, passwordHash: string) => {
    if (existing === undefined) return users.create({ email, passwordHash, now: now() })
    await verification.cancelPending(existing.id)
    const replaced = await users.replaceUnverifiedPassword({ id: existing.id, passwordHash })
    return replaced ? existing : "email_taken"
  }

  return {
    // `source` is the connection IP the sign-up throttle keys on (ADR 0012).
    signUp: async ({ email, password, source }: { email: string; password: string; source: string }) => {
      if (signUpThrottle.isBlocked(source)) {
        logInfo("auth_throttled", { action: "sign_up" })
        return { ok: false, code: "too_many_attempts" } as const
      }
      signUpThrottle.record(source)
      const normalisedEmail = normaliseEmail(email)
      const existing = await users.findByEmail(normalisedEmail)
      if (existing?.verified === true) return { ok: false, code: "email_taken" } as const
      // Nothing is created or replaced once the send cap is reached (D24).
      if (!verification.reserveSend(normalisedEmail)) return { ok: false, code: "too_many_attempts" } as const
      const passwordHash = await hashPassword(password)
      const user = await signUpUser(existing, normalisedEmail, passwordHash)
      if (user === "email_taken") return { ok: false, code: "email_taken" } as const
      const verificationToken = await verification.issue({ ...user, passwordHash })
      logInfo("auth_sign_up", { user_id: user.id })
      return { ok: true, verificationToken, email: user.email } as const
    },

    // Read from the database, so a changed profile shows on the next call (AC27).
    currentUser: (session: AuthenticatedSession): Promise<UserProfile | undefined> => users.findProfile(session.userId),
  }
}

export type UserService = ReturnType<typeof createUserService>
