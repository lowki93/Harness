import { randomUUID } from "node:crypto"

import type { AccountStore, AccountWithHash } from "../../src/account-store"

interface SessionRecord {
  readonly id: string
  readonly accountId: string
  readonly tokenHash: string
  lastUsedAt: Date
}

export const createInMemoryAccountStore = (): AccountStore => {
  const accounts = new Map<string, AccountWithHash>()
  const sessions = new Map<string, SessionRecord>()

  return {
    createAccount: async ({ email, passwordHash }) => {
      if ([...accounts.values()].some((account) => account.email === email)) return "email_taken"
      const account = { id: randomUUID(), email, passwordHash }
      accounts.set(account.id, account)
      return { id: account.id, email }
    },
    findAccountByEmail: async (email) =>
      [...accounts.values()].find((account) => account.email === email),
    createSession: async ({ accountId, tokenHash, now }) => {
      const id = randomUUID()
      sessions.set(id, { id, accountId, tokenHash, lastUsedAt: now })
    },
    findSessionByTokenHash: async (tokenHash) => {
      const session = [...sessions.values()].find((candidate) => candidate.tokenHash === tokenHash)
      const account = session === undefined ? undefined : accounts.get(session.accountId)
      if (session === undefined || account === undefined) return undefined
      return {
        sessionId: session.id,
        accountId: account.id,
        email: account.email,
        lastUsedAt: session.lastUsedAt,
      }
    },
    touchSession: async (sessionId, now) => {
      const session = sessions.get(sessionId)
      if (session !== undefined) session.lastUsedAt = now
    },
    deleteSession: async (sessionId) => {
      sessions.delete(sessionId)
    },
  }
}
