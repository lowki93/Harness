import { randomUUID } from "node:crypto"

import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import { isUsable, MAX_CODE_ATTEMPTS, type StoredVerification } from "../../../src/identity/domain/verification"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"
import type { UserWithPasswordHash } from "../../../src/identity/domain/user"

interface SessionRecord {
  readonly id: string
  readonly userId: string
  readonly tokenHash: string
  lastUsedAt: Date
}

export interface InMemoryRepositories {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly emailVerificationRepository: EmailVerificationRepository
}

// The two repositories share one state, like tables of one database: a session lookup joins its user.
export const createInMemoryRepositories = (): InMemoryRepositories => {
  const users = new Map<string, UserWithPasswordHash>()
  const sessions = new Map<string, SessionRecord>()
  const verifications = new Map<string, StoredVerification>()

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
  }

  const sessionRepository: SessionRepository = {
    create: async ({ userId, tokenHash, now }) => {
      const id = randomUUID()
      sessions.set(id, { id, userId, tokenHash, lastUsedAt: now })
    },
    findByTokenHash: async (tokenHash) => {
      const session = [...sessions.values()].find((candidate) => candidate.tokenHash === tokenHash)
      const user = session === undefined ? undefined : users.get(session.userId)
      if (session === undefined || user === undefined) return undefined
      return { sessionId: session.id, userId: user.id, email: user.email, lastUsedAt: session.lastUsedAt }
    },
    touch: async (sessionId, now) => {
      const session = sessions.get(sessionId)
      if (session !== undefined) session.lastUsedAt = now
    },
    delete: async (sessionId) => {
      sessions.delete(sessionId)
    },
    deleteOthers: async (userId, keepSessionId) => {
      for (const [id, session] of sessions) {
        if (session.userId === userId && id !== keepSessionId) sessions.delete(id)
      }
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
      return { userId: user.id, email: user.email }
    },
    delete: async (userId) => {
      verifications.delete(userId)
    },
  }

  return { userRepository, sessionRepository, emailVerificationRepository }
}
