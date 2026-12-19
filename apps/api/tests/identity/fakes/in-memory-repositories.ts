import { randomUUID } from "node:crypto"

import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { PasswordResetRepository } from "../../../src/identity/repositories/password-reset-repository"
import type { StoredPasswordReset } from "../../../src/identity/domain/password-reset"
import type { EmailChangeRepository } from "../../../src/identity/repositories/email-change-repository"
import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import type { StoredEmailChange } from "../../../src/identity/domain/account"
import type { PendingRegistration, StoredPasskey } from "../../../src/identity/domain/passkey"
import type { PasskeyRegistrationRepository } from "../../../src/identity/repositories/passkey-registration-repository"
import type { PasskeyRepository } from "../../../src/identity/repositories/passkey-repository"
import type { SecondFactorRepository } from "../../../src/identity/repositories/second-factor-repository"
import type { StoredSecondFactorStep } from "../../../src/identity/domain/second-factor"
import { isUsable, MAX_CODE_ATTEMPTS, type StoredVerification } from "../../../src/identity/domain/verification"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"
import type { UserWithPasswordHash } from "../../../src/identity/domain/user"
import type { NotificationRepository } from "../../../src/notifications/repositories/notification-repository"
import type { NotificationSettingsRepository } from "../../../src/notifications/repositories/notification-settings-repository"
import type { PushRegistrationRepository } from "../../../src/notifications/repositories/push-registration-repository"
import {
  createInMemoryNotificationRepository,
  createInMemoryNotificationSettingsRepository,
  createInMemoryPushRegistrationRepository,
} from "../../notifications/fakes/in-memory-notification-repositories"
import type { StravaConnectionRepository } from "../../../src/strava/repositories/strava-connection-repository"
import { createInMemoryStravaConnectionRepository } from "../../strava/fakes/in-memory-strava-connection-repository"

interface ProfileRecord {
  username: string | null
  fullName: string | null
  avatarKey: string | null
}

interface SessionRecord {
  readonly id: string
  readonly userId: string
  readonly tokenHash: string
  readonly deviceLabel: string | null
  readonly createdAt: Date
  lastUsedAt: Date
}

export interface InMemoryRepositories {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly emailVerificationRepository: EmailVerificationRepository
  readonly emailChangeRepository: EmailChangeRepository
  readonly passwordResetRepository: PasswordResetRepository
  readonly passkeyRepository: PasskeyRepository
  readonly passkeyRegistrationRepository: PasskeyRegistrationRepository
  readonly secondFactorRepository: SecondFactorRepository
  readonly notificationRepository: NotificationRepository
  readonly notificationSettingsRepository: NotificationSettingsRepository
  readonly pushRegistrationRepository: PushRegistrationRepository
  readonly stravaConnectionRepository: StravaConnectionRepository
}

// The two repositories share one state, like tables of one database: a session lookup joins its user.
export const createInMemoryRepositories = (): InMemoryRepositories => {
  const users = new Map<string, UserWithPasswordHash>()
  const profiles = new Map<string, ProfileRecord>()
  const profileOf = (id: string): ProfileRecord => profiles.get(id) ?? { username: null, fullName: null, avatarKey: null }
  const sessions = new Map<string, SessionRecord>()
  const verifications = new Map<string, StoredVerification>()
  const emailChanges = new Map<string, StoredEmailChange>()
  const passwordResets = new Map<string, StoredPasswordReset>()
  // Other contexts' tables that reference users: they drop a user's rows when it goes, like ON DELETE CASCADE.
  const userRemovedListeners: ((userId: string) => void)[] = []
  const cascadeUserRemoved = (userId: string) => {
    for (const listener of userRemovedListeners) listener(userId)
  }
  // Every way a session ends goes through `endSession`, so the push registrations follow like ON DELETE CASCADE (AC25).
  const sessionRemovedListeners: ((sessionId: string) => void)[] = []
  const endSession = (sessionId: string) => {
    sessions.delete(sessionId)
    for (const listener of sessionRemovedListeners) listener(sessionId)
  }
  const pushRegistrationRepository = createInMemoryPushRegistrationRepository({
    sessionOf: (sessionId) => sessions.get(sessionId),
    onSessionRemoved: (listener) => sessionRemovedListeners.push(listener),
  })
  const notificationRepository = createInMemoryNotificationRepository((listener) => userRemovedListeners.push(listener))
  const notificationSettingsRepository = createInMemoryNotificationSettingsRepository((listener) =>
    userRemovedListeners.push(listener),
  )

  const stravaConnectionRepository = createInMemoryStravaConnectionRepository((listener) => userRemovedListeners.push(listener))

  // Like ON DELETE CASCADE from users: the User's passkeys and pending registration go with it.
  const passkeys = new Map<string, StoredPasskey>()
  const registrations = new Map<string, PendingRegistration>()
  userRemovedListeners.push((userId) => {
    registrations.delete(userId)
    for (const [id, passkey] of passkeys) if (passkey.userId === userId) passkeys.delete(id)
  })
  const passkeyRepository: PasskeyRepository = {
    listByUserId: async (userId) =>
      [...passkeys.values()].filter((passkey) => passkey.userId === userId).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    create: async ({ now, ...input }) => {
      if ([...passkeys.values()].some((passkey) => passkey.credentialId === input.credentialId)) return "credential_taken"
      const passkey: StoredPasskey = { ...input, id: randomUUID(), createdAt: now, lastUsedAt: null }
      passkeys.set(passkey.id, passkey)
      return passkey
    },
    recordUse: async ({ passkeyId, counter, now }) => {
      const passkey = passkeys.get(passkeyId)
      if (passkey !== undefined) passkeys.set(passkeyId, { ...passkey, counter, lastUsedAt: now })
    },
    deleteForUser: async (userId, passkeyId) => {
      const passkey = passkeys.get(passkeyId)
      if (passkey === undefined || passkey.userId !== userId) return undefined
      passkeys.delete(passkeyId)
      return passkey
    },
  }
  const passkeyRegistrationRepository: PasskeyRegistrationRepository = {
    save: async ({ userId, challenge, expiresAt }) => void registrations.set(userId, { userId, challenge, expiresAt }),
    consume: async (userId, now) => {
      const row = registrations.get(userId)
      registrations.delete(userId)
      return row !== undefined && row.expiresAt > now ? row.challenge : undefined
    },
  }

  // Like ON DELETE CASCADE from users: one step per User, live while bound to the User's current password.
  const steps = new Map<string, StoredSecondFactorStep>()
  userRemovedListeners.push((userId) => void steps.delete(userId))
  const liveStep = (tokenHash: string, now: Date) => {
    const step = [...steps.values()].find((row) => row.tokenHash === tokenHash)
    if (step === undefined || step.expiresAt <= now || users.get(step.userId)?.passwordHash !== step.passwordHash) return undefined
    return step
  }
  const secondFactorRepository: SecondFactorRepository = {
    save: async ({ userId, tokenHash, passwordHash, expiresAt }) => {
      if (users.get(userId)?.passwordHash !== passwordHash) return false
      steps.set(userId, { userId, tokenHash, passwordHash, challenge: null, codeHash: null, handoffCodeHash: null, expiresAt, attempts: 0 })
      return true
    },
    findLive: async (tokenHash, now) => liveStep(tokenHash, now),
    setChallenge: async ({ tokenHash, challenge, now }) => {
      const step = liveStep(tokenHash, now)
      if (step === undefined) return undefined
      const updated = { ...step, challenge }
      steps.set(step.userId, updated)
      return updated
    },
    takeChallenge: async (tokenHash, now) => {
      const step = liveStep(tokenHash, now)
      if (step === undefined) return undefined
      steps.set(step.userId, { ...step, challenge: null })
      return step
    },
    setCode: async ({ tokenHash, codeHash, now }) => {
      const step = liveStep(tokenHash, now)
      if (step === undefined) return undefined
      const updated = { ...step, codeHash, attempts: 0 }
      steps.set(step.userId, updated)
      return updated
    },
    consumeAttempt: async (tokenHash, now) => {
      const step = liveStep(tokenHash, now)
      if (step === undefined || step.attempts >= MAX_CODE_ATTEMPTS) return undefined
      const updated = { ...step, attempts: step.attempts + 1 }
      steps.set(step.userId, updated)
      return updated
    },
    setHandoffCode: async ({ tokenHash, handoffCodeHash, now }) => {
      const step = liveStep(tokenHash, now)
      if (step === undefined) return false
      steps.set(step.userId, { ...step, handoffCodeHash })
      return true
    },
    consume: async ({ tokenHash, now, codeHash, handoffCodeHash }) => {
      const step = liveStep(tokenHash, now)
      if (step === undefined) return undefined
      if (codeHash !== undefined && step.codeHash !== codeHash) return undefined
      if (handoffCodeHash !== undefined && step.handoffCodeHash !== handoffCodeHash) return undefined
      steps.delete(step.userId)
      return { userId: step.userId, passwordHash: step.passwordHash }
    },
    delete: async (userId) => void steps.delete(userId),
  }

  const userRepository: UserRepository = {
    create: async ({ email, passwordHash }) => {
      if ([...users.values()].some((user) => user.email === email)) return "email_taken"
      const user = { id: randomUUID(), email, passwordHash, verified: false }
      users.set(user.id, user)
      return { id: user.id, email }
    },
    findByEmail: async (email) => [...users.values()].find((user) => user.email === email),
    findById: async (id) => users.get(id),
    replaceUnverifiedPassword: async ({ id, passwordHash }) => {
      const user = users.get(id)
      if (user === undefined || user.verified) return false
      users.set(id, { ...user, passwordHash })
      return true
    },
    updatePassword: async ({ id, currentHash, newHash }) => {
      const user = users.get(id)
      if (user === undefined || user.passwordHash !== currentHash) return false
      users.set(id, { ...user, passwordHash: newHash })
      return true
    },
    updateEmail: async ({ id, email }) => {
      if ([...users.values()].some((user) => user.id !== id && user.email === email)) return "email_taken"
      const user = users.get(id)
      if (user !== undefined) users.set(id, { ...user, email })
      return { id, email }
    },
    deleteUnverifiedByEmail: async (email) => {
      const holder = [...users.values()].find((user) => user.email === email && !user.verified)
      if (holder === undefined) return
      // Cascades like the foreign keys of the tables.
      users.delete(holder.id)
      profiles.delete(holder.id)
      verifications.delete(holder.id)
      emailChanges.delete(holder.id)
      passwordResets.delete(holder.id)
      for (const [sessionId, session] of sessions) if (session.userId === holder.id) endSession(sessionId)
      cascadeUserRemoved(holder.id)
    },
    findProfile: async (id) => {
      const user = users.get(id)
      return user === undefined ? undefined : { id, email: user.email, ...profileOf(id) }
    },
    updateProfile: async ({ id, username, fullName }) => {
      const user = users.get(id)
      if (user === undefined) return undefined
      if ([...profiles].some(([otherId, other]) => otherId !== id && username !== null && other.username === username)) {
        return "username_taken"
      }
      profiles.set(id, { ...profileOf(id), username, fullName })
      return { id, email: user.email, ...profileOf(id) }
    },
    setAvatarKey: async ({ id, avatarKey }) => {
      if (!users.has(id)) return false
      profiles.set(id, { ...profileOf(id), avatarKey })
      return true
    },
    deleteById: async (id) => {
      if (!users.delete(id)) return false
      profiles.delete(id)
      // Cascades like the foreign keys of the tables.
      verifications.delete(id)
      emailChanges.delete(id)
      passwordResets.delete(id)
      for (const [sessionId, session] of sessions) if (session.userId === id) endSession(sessionId)
      cascadeUserRemoved(id)
      return true
    },
  }

  const sessionRepository: SessionRepository = {
    create: async ({ userId, tokenHash, now, expectedPasswordHash, deviceLabel }) => {
      if (users.get(userId)?.passwordHash !== expectedPasswordHash) return undefined
      const id = randomUUID()
      sessions.set(id, { id, userId, tokenHash, deviceLabel, createdAt: now, lastUsedAt: now })
      return id
    },
    findByTokenHash: async (tokenHash) => {
      const session = [...sessions.values()].find((candidate) => candidate.tokenHash === tokenHash)
      const user = session === undefined ? undefined : users.get(session.userId)
      if (session === undefined || user === undefined) return undefined
      return { sessionId: session.id, userId: user.id, email: user.email, deviceLabel: session.deviceLabel, lastUsedAt: session.lastUsedAt }
    },
    listActive: async (userId, since) =>
      [...sessions.values()]
        .filter((session) => session.userId === userId && session.lastUsedAt >= since)
        .map((session) => ({
          sessionId: session.id,
          deviceLabel: session.deviceLabel,
          createdAt: session.createdAt,
          lastUsedAt: session.lastUsedAt,
        })),
    touch: async (sessionId, now) => {
      const session = sessions.get(sessionId)
      if (session !== undefined) session.lastUsedAt = now
    },
    delete: async (sessionId) => {
      endSession(sessionId)
    },
    deleteForUser: async (userId, sessionId) => {
      const session = sessions.get(sessionId)
      if (session?.userId !== userId) return undefined
      endSession(sessionId)
      return { sessionId, deviceLabel: session.deviceLabel }
    },
    deleteOthers: async (userId, keepSessionId) => {
      const ended: { sessionId: string; deviceLabel: string | null }[] = []
      for (const [id, session] of sessions) {
        if (session.userId === userId && id !== keepSessionId) {
          endSession(id)
          ended.push({ sessionId: id, deviceLabel: session.deviceLabel })
        }
      }
      return ended
    },
  }

  const emailVerificationRepository: EmailVerificationRepository = {
    // No await inside any step below: each is atomic, like the single SQL statement of the Kysely adapter.
    save: async ({ userId, tokenHash, codeHash, passwordHash, expiresAt }) => {
      const clash = [...verifications.values()].some((row) => row.tokenHash === tokenHash && row.userId !== userId)
      if (clash) throw new Error("duplicate key value violates unique constraint on token_hash")
      if (users.get(userId)?.passwordHash !== passwordHash) return
      verifications.set(userId, { userId, tokenHash, codeHash, passwordHash, expiresAt, attempts: 0 })
    },
    replaceCode: async ({ tokenHash, codeHash, expiresAt }) => {
      const row = [...verifications.values()].find((candidate) => candidate.tokenHash === tokenHash)
      if (row === undefined || users.get(row.userId)?.passwordHash !== row.passwordHash) return undefined
      const replaced = { ...row, codeHash, expiresAt, attempts: 0 }
      verifications.set(row.userId, replaced)
      return replaced
    },
    findByTokenHash: async (tokenHash) => [...verifications.values()].find((row) => row.tokenHash === tokenHash),
    consumeAttempt: async (tokenHash, now) => {
      const row = [...verifications.values()].find((candidate) => candidate.tokenHash === tokenHash)
      if (row === undefined) return { status: "unknown" }
      if (!isUsable(row, now)) return { status: "unusable", userId: row.userId }
      const verification = { ...row, attempts: row.attempts + 1 }
      verifications.set(row.userId, verification)
      return { status: "reserved", verification }
    },
    consumeAndVerify: async ({ tokenHash, codeHash, now }) => {
      const row = [...verifications.values()].find((candidate) => candidate.tokenHash === tokenHash)
      const user = row === undefined ? undefined : users.get(row.userId)
      if (
        row === undefined ||
        user === undefined ||
        row.codeHash !== codeHash ||
        row.passwordHash !== user.passwordHash ||
        row.attempts > MAX_CODE_ATTEMPTS ||
        now.getTime() >= row.expiresAt.getTime()
      )
        return undefined
      verifications.delete(row.userId)
      users.set(user.id, { ...user, verified: true })
      return { userId: user.id, email: user.email, passwordHash: user.passwordHash }
    },
    delete: async (userId) => {
      verifications.delete(userId)
    },
  }

  const emailChangeRepository: EmailChangeRepository = {
    // No await inside any step below: each is atomic, like the single SQL statement of the Kysely adapter.
    save: async ({ userId, newEmail, codeHash, expiresAt }) => {
      emailChanges.set(userId, { userId, newEmail, codeHash, expiresAt, attempts: 0 })
    },
    replaceCode: async ({ userId, codeHash, expiresAt }) => {
      const row = emailChanges.get(userId)
      if (row === undefined) return false
      emailChanges.set(userId, { ...row, codeHash, expiresAt, attempts: 0 })
      return true
    },
    find: async (userId) => emailChanges.get(userId),
    consumeAttempt: async (userId, now) => {
      const row = emailChanges.get(userId)
      if (row === undefined || row.attempts >= MAX_CODE_ATTEMPTS || now.getTime() >= row.expiresAt.getTime()) return undefined
      const reserved = { ...row, attempts: row.attempts + 1 }
      emailChanges.set(userId, reserved)
      return reserved
    },
    delete: async (userId) => {
      emailChanges.delete(userId)
    },
  }

  const passwordResetRepository: PasswordResetRepository = {
    // No await inside any step below: each is atomic, like the single statement or transaction of the Kysely adapter.
    save: async ({ userId, tokenHash, codeHash, expiresAt }) => {
      const clash = [...passwordResets.values()].some((row) => row.tokenHash === tokenHash && row.userId !== userId)
      if (clash) throw new Error("duplicate key value violates unique constraint on token_hash")
      passwordResets.set(userId, { userId, tokenHash, codeHash, expiresAt, attempts: 0 })
    },
    consumeAttempt: async (tokenHash, now) => {
      const row = [...passwordResets.values()].find((candidate) => candidate.tokenHash === tokenHash)
      if (row === undefined) return { status: "unknown" }
      if (row.attempts >= MAX_CODE_ATTEMPTS || now.getTime() >= row.expiresAt.getTime()) {
        return { status: "unusable", userId: row.userId }
      }
      const reset = { ...row, attempts: row.attempts + 1 }
      passwordResets.set(row.userId, reset)
      return { status: "reserved", reset }
    },
    consume: async ({ tokenHash, codeHash, newPasswordHash, now }) => {
      const row = [...passwordResets.values()].find((candidate) => candidate.tokenHash === tokenHash)
      const user = row === undefined ? undefined : users.get(row.userId)
      if (
        row === undefined ||
        user === undefined ||
        row.codeHash !== codeHash ||
        row.attempts > MAX_CODE_ATTEMPTS ||
        now.getTime() >= row.expiresAt.getTime()
      )
        return undefined
      passwordResets.delete(user.id)
      users.set(user.id, { ...user, passwordHash: newPasswordHash, verified: true })
      verifications.delete(user.id)
      emailChanges.delete(user.id)
      for (const [id, session] of sessions) if (session.userId === user.id) endSession(id)
      return { userId: user.id, email: user.email }
    },
  }

  return {
    userRepository,
    sessionRepository,
    emailVerificationRepository,
    emailChangeRepository,
    passwordResetRepository,
    passkeyRepository,
    passkeyRegistrationRepository,
    secondFactorRepository,
    notificationRepository,
    notificationSettingsRepository,
    pushRegistrationRepository,
    stravaConnectionRepository,
  }
}
