import { randomUUID } from "node:crypto"

import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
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
}

// The two repositories share one state, like two tables of one database: a session lookup joins its user.
export const createInMemoryRepositories = (): InMemoryRepositories => {
  const users = new Map<string, UserWithPasswordHash>()
  const sessions = new Map<string, SessionRecord>()

  const userRepository: UserRepository = {
    create: async ({ email, passwordHash }) => {
      if ([...users.values()].some((user) => user.email === email)) return "email_taken"
      const user = { id: randomUUID(), email, passwordHash }
      users.set(user.id, user)
      return { id: user.id, email }
    },
    findByEmail: async (email) => [...users.values()].find((user) => user.email === email),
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

  return { userRepository, sessionRepository }
}
