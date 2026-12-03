import { randomUUID } from "node:crypto"

import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import type { StoredVerification } from "../../../src/identity/domain/verification"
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
      if (user !== undefined && !user.verified) users.set(id, { ...user, passwordHash })
    },
    markVerified: async ({ id }) => {
      const user = users.get(id)
      if (user !== undefined) users.set(id, { ...user, verified: true })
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
  }

  const emailVerificationRepository: EmailVerificationRepository = {
    save: async ({ userId, tokenHash, codeHash, expiresAt }) => {
      const clash = [...verifications.values()].some((row) => row.tokenHash === tokenHash && row.userId !== userId)
      if (clash) throw new Error("duplicate key value violates unique constraint on token_hash")
      verifications.set(userId, { userId, tokenHash, codeHash, expiresAt, attempts: 0 })
    },
    findByTokenHash: async (tokenHash) => [...verifications.values()].find((row) => row.tokenHash === tokenHash),
    recordFailedAttempt: async (userId) => {
      const row = verifications.get(userId)
      if (row !== undefined) verifications.set(userId, { ...row, attempts: row.attempts + 1 })
    },
    delete: async (userId) => {
      verifications.delete(userId)
    },
  }

  return { userRepository, sessionRepository, emailVerificationRepository }
}
