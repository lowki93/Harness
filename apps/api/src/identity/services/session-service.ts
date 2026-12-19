import { createHash, randomBytes } from "node:crypto"

import { logInfo } from "../../shared/log"
import { noNotifier, type Notifier } from "../../shared/notifier"
import { closeProfileStreams, type ProfileEvents, noProfileEvents } from "../../shared/profile-events"
import { hashPassword, verifyPassword } from "../../shared/password"
import { normaliseEmail } from "../domain/email"
import { SECOND_FACTOR_LIFETIME_MS } from "../domain/second-factor"
import { generateVerificationToken, hashSecret } from "../domain/verification"
import type { AuthenticatedSession, EndedSession } from "../domain/session"
import type { PasskeyRepository } from "../repositories/passkey-repository"
import type { SecondFactorRepository } from "../repositories/second-factor-repository"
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
  // A User with a passkey needs a second factor to get a session (D14): the step is kept in the second-factor repository.
  readonly passkeys: PasskeyRepository
  readonly secondFactorSteps: SecondFactorRepository
  readonly now: () => Date
  readonly profileEvents?: ProfileEvents
  readonly notifier?: Notifier
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

export const createSessionService = ({
  users,
  sessions,
  verification,
  passkeys,
  secondFactorSteps,
  now,
  profileEvents = noProfileEvents,
  notifier = noNotifier,
}: SessionServiceDependencies) => {
  const logInThrottle = createLogInAttemptThrottle(now)
  // Verified against when the email is unknown, so a wrong email costs about as much as a wrong password.
  let decoyHash: Promise<string> | undefined
  const getDecoyHash = () => (decoyHash ??= hashPassword(randomBytes(16).toString("hex")))

  // Only the SHA-256 hash of the token is stored. Answers the token and the new session id, or undefined when the
  // user's password hash is no longer `expectedPasswordHash`: a password change landed after the credentials were
  // checked, so no session is opened. Opening a session notifies nobody: callers decide (sign-up verification does not).
  const open = async (userId: string, expectedPasswordHash: string, deviceLabel: string | null = null) => {
    const token = randomBytes(32).toString("base64url")
    const sessionId = await sessions.create({ userId, tokenHash: hashToken(token), now: now(), expectedPasswordHash, deviceLabel })
    return sessionId === undefined ? undefined : { token, sessionId }
  }

  // The acting session names itself: the User sees which Device logged the others out (AC3, AC4).
  const tellDevicesLoggedOut = (actor: AuthenticatedSession, devices: readonly EndedSession[]) =>
    notifier.devicesLoggedOut({
      userId: actor.userId,
      email: actor.email,
      actorSessionId: actor.sessionId,
      actorDeviceLabel: actor.deviceLabel,
      devices,
      at: now(),
    })

  return {
    // Opens a session for a user who proved `expectedPasswordHash`; returns its token and id, or undefined when it changed.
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
        if ((await passkeys.listByUserId(user.id)).length > 0) {
          // Email verification came first above (D21); now the password alone is not enough (D14): no session, no new sign-in.
          const secondFactorToken = generateVerificationToken()
          const saved = await secondFactorSteps.save({
            userId: user.id,
            tokenHash: hashSecret(secondFactorToken),
            passwordHash: user.passwordHash,
            expiresAt: new Date(now().getTime() + SECOND_FACTOR_LIFETIME_MS),
          })
          if (!saved) {
            // The password changed between the check and the step: the checked one no longer holds.
            attempt.fail()
            logInfo("auth_log_in_failed", { user_id: user.id })
            return { ok: false, code: "unauthenticated" } as const
          }
          attempt.succeed()
          logInfo("auth_second_factor_required", { user_id: user.id })
          return { ok: true, status: "second_factor_required", secondFactorToken, email: user.email } as const
        }
        const opened = await open(user.id, user.passwordHash, deviceLabel)
        if (opened === undefined) {
          // The password changed between the check and the session: the checked one no longer holds.
          attempt.fail()
          logInfo("auth_log_in_failed", { user_id: user.id })
          return { ok: false, code: "unauthenticated" } as const
        }
        attempt.succeed()
        logInfo("auth_log_in_succeeded", { user_id: user.id })
        await notifier.newSignIn({ userId: user.id, email: user.email, sessionId: opened.sessionId, deviceLabel, at: now() })
        return { ok: true, status: "signed_in", token: opened.token, email: user.email } as const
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
      const opened = await open(result.userId, result.passwordHash, deviceLabel)
      if (opened === undefined) return { ok: false, code: "unauthenticated" } as const
      return { ok: true, token: opened.token, email: result.email } as const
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
        deviceLabel: stored.deviceLabel,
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
      if (deleted !== undefined) {
        logInfo("user_session_revoked", { user_id: session.userId, session_id: sessionId })
        await closeProfileStreams(profileEvents, session.userId, { kind: "session", sessionId })
        // Ending one's own Device is a log out, not news (AC5).
        if (deleted.sessionId !== session.sessionId) await tellDevicesLoggedOut(session, [deleted])
      }
    },

    // Ends every session of the caller except the current one.
    revokeOthers: async (session: AuthenticatedSession) => {
      const deleted = await sessions.deleteOthers(session.userId, session.sessionId)
      logInfo("other_user_sessions_revoked", { user_id: session.userId, count: String(deleted.length) })
      await closeProfileStreams(profileEvents, session.userId, { kind: "others", keepSessionId: session.sessionId })
      if (deleted.length > 0) await tellDevicesLoggedOut(session, deleted)
    },

    logOut: async (session: AuthenticatedSession) => {
      await sessions.delete(session.sessionId)
      logInfo("auth_log_out", { user_id: session.userId })
      await closeProfileStreams(profileEvents, session.userId, { kind: "session", sessionId: session.sessionId })
    },
  }
}

export type SessionService = ReturnType<typeof createSessionService>
