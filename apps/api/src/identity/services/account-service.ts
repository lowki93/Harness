import { type AvatarStorage, purgeAvatarPrefix } from "../../shared/avatar-storage"
import { logError, logInfo } from "../../shared/log"
import type { Mailer } from "../../shared/mailer"
import { closeProfileStreams, type ProfileEvents, noProfileEvents, publishProfile } from "../../shared/profile-events"
import { hashPassword, verifyPassword } from "../../shared/password"
import type { Background } from "../../shared/request-pool"
import { noCleanup, noUserDeletionHook, type UserDeletionHook } from "../../shared/user-deletion-hook"
import { emailChangeCodeEmail, emailChangedEmail, passwordChangedEmail, userDeletedEmail } from "../domain/account"
import { normaliseEmail } from "../domain/email"
import type { AuthenticatedSession } from "../domain/session"
import type { UserWithPasswordHash } from "../domain/user"
import { toProfileView } from "./profile-view"
import { CODE_LIFETIME_MS, codeMatches, generateCode, hashSecret } from "../domain/verification"
import type { EmailChangeRepository } from "../repositories/email-change-repository"
import type { SessionRepository } from "../repositories/session-repository"
import type { UserRepository } from "../repositories/user-repository"
import { createPasswordCheckThrottle, type createVerificationSendThrottle } from "./throttle"

type PasswordCheckTicket = NonNullable<ReturnType<ReturnType<typeof createPasswordCheckThrottle>["acquire"]>>

export interface AccountServiceDependencies {
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly emailChanges: EmailChangeRepository
  readonly mailer: Mailer
  readonly now: () => Date
  // Public web origin the code link points to (D29).
  readonly appBaseUrl: string
  // One send cap per address, shared with sign-up verification (D23).
  readonly sendThrottle: ReturnType<typeof createVerificationSendThrottle>
  // Absent when photo storage is unavailable: deleting a User then has no photo to purge.
  readonly avatarStorage?: AvatarStorage
  // Runs the photo purge after the response (waitUntil on the Worker). Without one the purge simply runs unawaited.
  readonly background?: Background
  readonly profileEvents?: ProfileEvents
  // Other contexts clean what hangs off the User (D29). Absent does nothing.
  readonly userDeletionHook?: UserDeletionHook
}

export const createAccountService = ({
  users,
  sessions,
  emailChanges,
  mailer,
  now,
  appBaseUrl,
  sendThrottle,
  avatarStorage,
  background = () => {},
  profileEvents = noProfileEvents,
  userDeletionHook = noUserDeletionHook,
}: AccountServiceDependencies) => {
  const passwordCheckThrottle = createPasswordCheckThrottle(now)

  const newExpiry = () => new Date(now().getTime() + CODE_LIFETIME_MS)

  // Counts one send to this address against the hourly cap (D23); false when the cap is reached.
  const reserveSend = (address: string) => {
    if (sendThrottle.isBlocked(address)) {
      logInfo("auth_throttled", { action: "verification_send" })
      return false
    }
    sendThrottle.record(address)
    return true
  }

  // Starts the send without awaiting it (D20): the mailer never throws and logs its own failures.
  const sendCode = (to: string, code: string) => {
    void mailer.send(emailChangeCodeEmail({ to, code, appBaseUrl }))
  }

  // Best effort (D14, D25): the account is already gone, so a storage failure is logged by id for a later cleanup and never surfaces.
  const purgeAvatars = (userId: string) => {
    if (avatarStorage === undefined) return
    background(
      purgeAvatarPrefix(avatarStorage, userId).catch((error: unknown) => {
        logError("avatar_cleanup_failed", error, { user_id: userId })
      }),
    )
  }

  // What other contexts must read before the cascade removes it (D29). A hook that fails must not block the deletion.
  const prepareCleanup = async (userId: string) => {
    try {
      return await userDeletionHook.prepare(userId)
    } catch (error) {
      logError("user_deletion_prepare_failed", error, { user_id: userId })
      return noCleanup
    }
  }

  // The throttled current-password check of both flows (D8, D23). The ticket reserves a slot before the first await,
  // so parallel guesses cannot slip past the limit. `proceed` settles the ticket; a throw of ours counts for nothing.
  const withPasswordCheck = async <Result>(
    userId: string,
    currentPassword: string,
    proceed: (user: UserWithPasswordHash, attempt: PasswordCheckTicket) => Promise<Result>,
  ) => {
    const attempt = passwordCheckThrottle.acquire(userId)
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
      return withPasswordCheck(session.userId, currentPassword, async (user, attempt) => {
        const newHash = await hashPassword(newPassword)
        const updated = await users.updatePassword({ id: user.id, currentHash: user.passwordHash, newHash })
        if (!updated) {
          // The password changed under us (D25): not a wrong guess, so it counts for nothing.
          attempt.cancel()
          return { ok: false, code: "incorrect_password" } as const
        }
        attempt.succeed()
        await sessions.deleteOthers(user.id, session.sessionId)
        await closeProfileStreams(profileEvents, user.id, { kind: "others", keepSessionId: session.sessionId })
        void mailer.send(passwordChangedEmail({ to: user.email, changedAt: now() }))
        logInfo("account_password_changed", { user_id: user.id })
        return { ok: true } as const
      })
    },

    // Checks the current password behind the per-User throttle, then erases the User with everything attached (D14).
    // The loser of a concurrent double submit still answers ok, but sends no notice and logs nothing.
    deleteUser: async ({
      session,
      currentPassword,
    }: {
      readonly session: AuthenticatedSession
      readonly currentPassword: string
    }) => {
      return withPasswordCheck(session.userId, currentPassword, async (user, attempt) => {
        attempt.succeed()
        const cleanup = await prepareCleanup(user.id)
        const removed = await users.deleteById(user.id)
        if (removed) {
          background(cleanup().catch((error: unknown) => logError("user_deletion_cleanup_failed", error, { user_id: user.id })))
          void mailer.send(userDeletedEmail({ to: user.email, deletedAt: now() }))
          logInfo("user_deleted", { user_id: user.id })
          await closeProfileStreams(profileEvents, user.id, { kind: "all" })
          purgeAvatars(user.id)
        }
        return { ok: true } as const
      })
    },

    // Sends a code to the new address; the old email stays the login until the code is confirmed (D6, D13).
    requestEmailChange: async ({
      session,
      newEmail,
      currentPassword,
    }: {
      readonly session: AuthenticatedSession
      readonly newEmail: string
      readonly currentPassword: string
    }) => {
      const target = normaliseEmail(newEmail)
      if (target === normaliseEmail(session.email)) return { ok: false, code: "email_unchanged" } as const
      return withPasswordCheck(session.userId, currentPassword, async (user, attempt) => {
        attempt.succeed()
        // An unverified holder does not block the change (D15); only a verified one does.
        const holder = await users.findByEmail(target)
        if (holder?.verified === true) return { ok: false, code: "email_taken" } as const
        if (!reserveSend(target)) return { ok: false, code: "too_many_attempts" } as const
        const code = generateCode()
        await emailChanges.save({
          userId: user.id,
          newEmail: target,
          codeHash: hashSecret(code),
          expiresAt: newExpiry(),
        })
        sendCode(target, code)
        logInfo("account_email_change_requested", { user_id: user.id })
        return { ok: true } as const
      })
    },

    // The attempt is reserved before the comparison, so parallel guesses cannot share a count (D25). The unique index
    // on users.email is the final arbiter of a race for the address.
    confirmEmailChange: async ({ session, code }: { readonly session: AuthenticatedSession; readonly code: string }) => {
      const pending = await emailChanges.consumeAttempt(session.userId, now())
      if (pending === undefined) {
        logInfo("account_email_change_failed", { user_id: session.userId, reason: "expired" })
        return { ok: false, code: "code_expired" } as const
      }
      if (!codeMatches(code, pending.codeHash)) {
        logInfo("account_email_change_failed", { user_id: session.userId, reason: "incorrect" })
        return { ok: false, code: "incorrect_code" } as const
      }
      await users.deleteUnverifiedByEmail(pending.newEmail)
      const updated = await users.updateEmail({ id: session.userId, email: pending.newEmail })
      await emailChanges.delete(session.userId)
      if (updated === "email_taken") {
        logInfo("account_email_change_failed", { user_id: session.userId, reason: "taken" })
        return { ok: false, code: "email_taken" } as const
      }
      void mailer.send(emailChangedEmail({ to: session.email, changedAt: now() }))
      logInfo("account_email_changed", { user_id: session.userId })
      // The route answers with the whole profile, like GET /v1/users/me.
      const profile = await users.findProfile(session.userId)
      if (profile === undefined) return { ok: false, code: "unauthenticated" } as const
      // Every open stream of the user catches up with the new email (D18).
      await publishProfile(profileEvents, session.userId, toProfileView(profile, avatarStorage))
      return { ok: true, profile } as const
    },

    // Replaces the code in place, keeping the address; no pending change answers code_expired (D30).
    resendEmailChange: async (session: AuthenticatedSession) => {
      const pending = await emailChanges.find(session.userId)
      if (pending === undefined) return { ok: false, code: "code_expired" } as const
      if (!reserveSend(pending.newEmail)) return { ok: false, code: "too_many_attempts" } as const
      const code = generateCode()
      const replaced = await emailChanges.replaceCode({
        userId: session.userId,
        codeHash: hashSecret(code),
        expiresAt: newExpiry(),
      })
      if (!replaced) return { ok: false, code: "code_expired" } as const
      sendCode(pending.newEmail, code)
      return { ok: true } as const
    },
  }
}

export type AccountService = ReturnType<typeof createAccountService>
