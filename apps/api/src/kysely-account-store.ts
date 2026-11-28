import { randomUUID } from "node:crypto"

import type { Kysely } from "kysely"

import type { AccountStore } from "./account-store"
import type { Database } from "./database"

const uniqueViolationCode = "23505"

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === uniqueViolationCode

export const createKyselyAccountStore = (database: Kysely<Database>): AccountStore => ({
  createAccount: async ({ email, passwordHash, now }) => {
    const id = randomUUID()
    try {
      await database
        .insertInto("accounts")
        .values({ id, email, password_hash: passwordHash, created_at: now })
        .execute()
    } catch (error) {
      if (isUniqueViolation(error)) return "email_taken"
      throw error
    }
    return { id, email }
  },

  findAccountByEmail: async (email) => {
    const row = await database
      .selectFrom("accounts")
      .select(["id", "email", "password_hash"])
      .where("email", "=", email)
      .executeTakeFirst()
    return row === undefined ? undefined : { id: row.id, email: row.email, passwordHash: row.password_hash }
  },

  createSession: async ({ accountId, tokenHash, now }) => {
    await database
      .insertInto("account_sessions")
      .values({ id: randomUUID(), account_id: accountId, token_hash: tokenHash, created_at: now, last_used_at: now })
      .execute()
  },

  findSessionByTokenHash: async (tokenHash) => {
    const row = await database
      .selectFrom("account_sessions")
      .innerJoin("accounts", "accounts.id", "account_sessions.account_id")
      .select(["account_sessions.id", "account_sessions.account_id", "accounts.email", "account_sessions.last_used_at"])
      .where("account_sessions.token_hash", "=", tokenHash)
      .executeTakeFirst()
    return row === undefined
      ? undefined
      : { sessionId: row.id, accountId: row.account_id, email: row.email, lastUsedAt: row.last_used_at }
  },

  touchSession: async (sessionId, now) => {
    await database.updateTable("account_sessions").set({ last_used_at: now }).where("id", "=", sessionId).execute()
  },

  deleteSession: async (sessionId) => {
    await database.deleteFrom("account_sessions").where("id", "=", sessionId).execute()
  },
})
