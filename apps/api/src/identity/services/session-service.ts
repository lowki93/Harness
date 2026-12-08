import { createHash, randomBytes } from "node:crypto"

import { logInfo } from "../../shared/log"
import { closeProfileStreams, type ProfileEvents, noProfileEvents } from "../../shared/profile-events"
import { hashPassword, verifyPassword } from "../../shared/password"
import { normaliseEmail } from "../domain/email"
import type { AuthenticatedSession } from "../domain/session"
import type { SessionRepository } from "../repositories/session-repository"
import type { UserRepository } from "../repositories/user-repository"
import { createLogInAttemptThrottle } from "./throttle"
import type { VerificationService } from "./verification-service"

const DAY_MS = 24 * 60 * 60 * 1000
export const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60
const SESSION_LIFETIME_MS = SESSION_LIFETIME_SECONDS * 1000

export interface SessionServiceDependencies {
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly verification: VerificationService
  readonly now: () => Date
  readonly profileEvents?: ProfileEvents
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

export const createSessionService = ({
  users,
  sessions,
  verification,
  now,
  profileEvents = noProfileEvents,
}: SessionServiceDependencies) => {
  const logInThrottle = createLogInAttemptThrottle(now)
  // Verified against when the email is unknown, so a wrong email costs about as much as a wrong password.
  let decoyHash: Promise<string> | undefined
  const getDecoyHash = () => (decoyHash ??= hashPassword(randomBytes(16).toString("hex")))

  // Only the SHA-256 hash of the token is stored. Answers undefined when the user's password hash is no longer
  // `expectedPasswordHash`: a password change landed after the credentials were checked, so no session is opened.
  const open = async (userId: string, expectedPasswordHash: string, deviceLabel: string | null = null) => {
    const token = randomBytes(32).toString("base64url")
    const created = await sessions.create({ userId, tokenHash: hashToken(token), now: now(), expectedPasswordHash, deviceLabel })
    return created ? token : undefined
  }

  return {
    // Opens a session for a user who proved `expectedPasswordHash`; returns its token, or undefined when it changed.
    open,

    logIn: async (credentials: { email: string; password: string }, deviceLabel: string | null = null) => {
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
        const valid = await verifyPassword(credentials.password, user?.passwordHash ?? (await getDecoyHash()))
        if (user === undefined || !valid) {
          attempt.fail()
          logInfo("auth_log_in_failed", user === undefined ? {} : { user_id: user.id })
          return { ok: false, code: "unauthenticated" } as const
        }
        if (!user.verified) {
          // The password is right: the ticket settles as a success whatever the send cap says (D24).
          if (!verification.reserveSend(user.email)) {
            attempt.succeed()
            return { ok: false, code: "too_many_attempts" } as const
          }
          const verificationToken = await verification.issue(user)
          attempt.succeed()
          return { ok: true, status: "verification_required", verificationToken, email: user.email } as const
        }
        const token = await open(user.id, user.passwordHash, deviceLabel)
        if (token === undefined) {
          // The password changed between the check and the session: the checked one no longer holds.
          attempt.fail()
          logInfo("auth_log_in_failed", { user_id: user.id })
          return { ok: false, code: "unauthenticated" } as const
        }
        attempt.succeed()
        logInfo("auth_log_in_succeeded", { user_id: user.id })
        return { ok: true, status: "signed_in", token, email: user.email } as const
      } catch (error) {
        // A failure of ours (repository down) is not a wrong guess: do not count it.
        attempt.cancel()
        throw error
      }
    },

    // Lifts the log-in lock of an email, e.g. after a password reset proved control of the address (D19).
    forget: (email: string) => {
      logInThrottle.forget(normaliseEmail(email))
    },

    // Confirms the emailed code, then opens a session exactly like log in.
    verify: async (input: { readonly verificationToken: string; readonly code: string }, deviceLabel: string | null = null) => {
      const result = await verification.verify(input)
      if (!result.ok) return result
      // The hash the verification row was bound to: a reset after the code was consumed makes the session insert fail.
      const token = await open(result.userId, result.passwordHash, deviceLabel)
      if (token === undefined) return { ok: false, code: "unauthenticated" } as const
      return { ok: true, token, email: result.email } as const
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

    // Whether the session's row still exists: a stream registered after its session ended checks this (CWE-367).
    isActive: async (session: AuthenticatedSession) => (await sessions.findByTokenHash(hashToken(session.token))) !== undefined,

    // The caller's sessions used within the session lifetime, the caller's own first, then the latest active.
    list: async (session: AuthenticatedSession) => {
      const active = await sessions.listActive(session.userId, new Date(now().getTime() - SESSION_LIFETIME_MS))
      return active
        .map((entry) => ({
          id: entry.sessionId,
          label: entry.deviceLabel,
          signedInAt: entry.createdAt,
          lastActiveAt: entry.lastUsedAt,
          current: entry.sessionId === session.sessionId,
        }))
        .sort(
          (left, right) =>
            Number(right.current) - Number(left.current) || right.lastActiveAt.getTime() - left.lastActiveAt.getTime(),
        )
    },

    // Ends one of the caller's sessions (possibly the current one). Idempotent: an unknown, ended or foreign id
    // deletes nothing and logs nothing.
    revoke: async (session: AuthenticatedSession, sessionId: string) => {
      const deleted = await sessions.deleteForUser(session.userId, sessionId)
      if (deleted > 0) {
        logInfo("user_session_revoked", { user_id: session.userId, session_id: sessionId })
        await closeProfileStreams(profileEvents, session.userId, { kind: "session", sessionId })
      }
    },

    // Ends every session of the caller except the current one.
    revokeOthers: async (session: AuthenticatedSession) => {
      const count = await sessions.deleteOthers(session.userId, session.sessionId)
      logInfo("other_user_sessions_revoked", { user_id: session.userId, count: String(count) })
      await closeProfileStreams(profileEvents, session.userId, { kind: "others", keepSessionId: session.sessionId })
    },

    logOut: async (session: AuthenticatedSession) => {
      await sessions.delete(session.sessionId)
      logInfo("auth_log_out", { user_id: session.userId })
      await closeProfileStreams(profileEvents, session.userId, { kind: "session", sessionId: session.sessionId })
    },
  }
}

export type SessionService = ReturnType<typeof createSessionService>
