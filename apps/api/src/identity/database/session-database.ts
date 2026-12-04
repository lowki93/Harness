import { randomUUID } from "node:crypto"

import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { SessionRepository } from "../repositories/session-repository"

export const createSessionDatabase = (database: Kysely<Database>): SessionRepository => ({
  create: async ({ userId, tokenHash, now }) => {
    await database
      .insertInto("user_sessions")
      .values({ id: randomUUID(), user_id: userId, token_hash: tokenHash, created_at: now, last_used_at: now })
      .execute()
  },

  findByTokenHash: async (tokenHash) => {
    const row = await database
      .selectFrom("user_sessions")
      .innerJoin("users", "users.id", "user_sessions.user_id")
      .select(["user_sessions.id", "user_sessions.user_id", "users.email", "user_sessions.last_used_at"])
      .where("user_sessions.token_hash", "=", tokenHash)
      .executeTakeFirst()
    return row === undefined
      ? undefined
      : { sessionId: row.id, userId: row.user_id, email: row.email, lastUsedAt: row.last_used_at }
  },

  touch: async (sessionId, now) => {
    await database.updateTable("user_sessions").set({ last_used_at: now }).where("id", "=", sessionId).execute()
  },

  delete: async (sessionId) => {
    await database.deleteFrom("user_sessions").where("id", "=", sessionId).execute()
  },

  deleteAllForUser: async (userId) => {
    await database.deleteFrom("user_sessions").where("user_id", "=", userId).execute()
  },

  deleteOthers: async (userId, keepSessionId) => {
    await database
      .deleteFrom("user_sessions")
      .where("user_id", "=", userId)
      .where("id", "!=", keepSessionId)
      .execute()
  },
})
