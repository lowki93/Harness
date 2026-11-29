import { createHash, randomBytes } from "node:crypto"

import { logInfo } from "../../shared/log"
import type { AuthenticatedSession } from "../domain/session"
import type { SessionRepository } from "../repositories/session-repository"
import type { UserRepository } from "../repositories/user-repository"
import { createLogInAttemptThrottle } from "./throttle"

const DAY_MS = 24 * 60 * 60 * 1000
export const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60
const SESSION_LIFETIME_MS = SESSION_LIFETIME_SECONDS * 1000

export interface SessionServiceDependencies {
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly now: () => Date
}

const normaliseEmail = (email: string) => email.trim().toLowerCase()

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

export const createSessionService = ({ users, sessions, now }: SessionServiceDependencies) => {
  const logInThrottle = createLogInAttemptThrottle(now)
  // Verified against when the email is unknown, so a wrong email costs about as much as a wrong password.
  let decoyHash: Promise<string> | undefined
  const getDecoyHash = () => (decoyHash ??= Bun.password.hash(randomBytes(16).toString("hex"), "argon2id"))

  // Only the SHA-256 hash of the token is stored.
  const open = async (userId: string) => {
    const token = randomBytes(32).toString("base64url")
    await sessions.create({ userId, tokenHash: hashToken(token), now: now() })
    return token
  }

  return {
    // Opens a session for a user and returns its token.
    open,

    logIn: async (credentials: { email: string; password: string }) => {
      const email = normaliseEmail(credentials.email)
      // The attempt reserves a slot before the first await, so parallel guesses cannot slip past the limit. It settles
      // below as a failure (wrong password), a success, or nothing (the log in threw).
      const attempt = logInThrottle.acquire(email)
      if (attempt === undefined) {
        logInfo("auth_throttled", { action: "log_in" })
        return { ok: false, code: "too_many_attempts" } as const
      }
      try {
        const user = await users.findByEmail(email)
        const valid = await Bun.password.verify(credentials.password, user?.passwordHash ?? (await getDecoyHash()))
        if (user === undefined || !valid) {
          attempt.fail()
          logInfo("auth_log_in_failed", user === undefined ? {} : { user_id: user.id })
          return { ok: false, code: "unauthenticated" } as const
        }
        const token = await open(user.id)
        attempt.succeed()
        logInfo("auth_log_in_succeeded", { user_id: user.id })
        return { ok: true, token, email: user.email } as const
      } catch (error) {
        // A failure of ours (repository down) is not a wrong guess: do not count it.
        attempt.cancel()
        throw error
      }
    },

    authenticate: async (token: string | undefined) => {
      if (token === undefined || token === "") return { ok: false, code: "unauthenticated" } as const
      const stored = await sessions.findByTokenHash(hashToken(token))
      if (stored === undefined) return { ok: false, code: "unauthenticated" } as const
      const current = now()
      const idle = current.getTime() - stored.lastUsedAt.getTime()
      if (idle > SESSION_LIFETIME_MS) return { ok: false, code: "session_expired" } as const
      const renewed = idle >= DAY_MS
      if (renewed) await sessions.touch(stored.sessionId, current)
      const session: AuthenticatedSession = {
        sessionId: stored.sessionId,
        userId: stored.userId,
        email: stored.email,
        token,
        renewed,
      }
      return { ok: true, session } as const
    },

    logOut: async (session: AuthenticatedSession) => {
      await sessions.delete(session.sessionId)
      logInfo("auth_log_out", { user_id: session.userId })
    },
  }
}

export type SessionService = ReturnType<typeof createSessionService>
