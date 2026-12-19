import { logInfo } from "../../shared/log"
import { verifyPassword } from "../../shared/password"
import type { UserWithPasswordHash } from "../domain/user"
import type { UserRepository } from "../repositories/user-repository"
import { createPasswordCheckThrottle } from "./throttle"

export type PasswordCheckTicket = NonNullable<ReturnType<ReturnType<typeof createPasswordCheckThrottle>["acquire"]>>

// The throttled current-password check of every flow that asks for it (D8, D23, D11): change password, change email,
// delete the account, add and remove a passkey. One instance serves them all, so their failures share one count per User:
// 5 in 15 minutes.
export const createPasswordCheck = ({ users, now }: { readonly users: UserRepository; readonly now: () => Date }) => {
  const throttle = createPasswordCheckThrottle(now)

  // The ticket reserves a slot before the first await, so parallel guesses cannot slip past the limit. `proceed` settles
  // the ticket; a throw of ours counts for nothing.
  return async <Result>(
    userId: string,
    currentPassword: string,
    proceed: (user: UserWithPasswordHash, attempt: PasswordCheckTicket) => Promise<Result>,
  ) => {
    const attempt = throttle.acquire(userId)
    if (attempt === undefined) {
      logInfo("auth_throttled", { action: "password_check" })
      return { ok: false, code: "too_many_attempts" } as const
    }
    try {
      const user = await users.findById(userId)
      if (user === undefined || !(await verifyPassword(currentPassword, user.passwordHash))) {
        attempt.fail()
        return { ok: false, code: "incorrect_password" } as const
      }
      return await proceed(user, attempt)
    } catch (error) {
      attempt.cancel()
      throw error
    }
  }
}

export type PasswordCheck = ReturnType<typeof createPasswordCheck>
