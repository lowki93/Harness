import { randomUUID } from "node:crypto"

import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { SessionRepository } from "../repositories/session-repository"

export const createSessionDatabase = (database: Kysely<Database>): SessionRepository => ({
  create: async ({ userId, tokenHash, now, expectedPasswordHash, deviceLabel }) => {
    // One statement: the session exists only if the user still holds the checked password hash. `for share` locks the
    // user row, so the insert waits for an in-flight password change and re-checks the hash once it commits.
    const result = await sql`
      insert into user_sessions (id, user_id, token_hash, created_at, last_used_at, device_label)
      select ${randomUUID()}, ${userId}, ${tokenHash}, ${now}, ${now}, ${deviceLabel}
      where exists (select 1 from users where id = ${userId} and password_hash = ${expectedPasswordHash} for share)
    `.execute(database)
    return Number(result.numAffectedRows ?? 0) > 0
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

  listActive: async (userId, since) => {
    const rows = await database
      .selectFrom("user_sessions")
      .select(["id", "device_label", "created_at", "last_used_at"])
      .where("user_id", "=", userId)
      .where("last_used_at", ">=", since)
      .execute()
    return rows.map((row) => ({
      sessionId: row.id,
      deviceLabel: row.device_label,
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
    }))
  },

  touch: async (sessionId, now) => {
    await database.updateTable("user_sessions").set({ last_used_at: now }).where("id", "=", sessionId).execute()
  },

  delete: async (sessionId) => {
    await database.deleteFrom("user_sessions").where("id", "=", sessionId).execute()
  },

  // Revokes every session of the user except the one the caller keeps (D9).
  deleteOthers: async (userId, keepSessionId) => {
    const result = await database
      .deleteFrom("user_sessions")
      .where("user_id", "=", userId)
      .where("id", "!=", keepSessionId)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  },

  deleteForUser: async (userId, sessionId) => {
    const result = await database
      .deleteFrom("user_sessions")
      .where("user_id", "=", userId)
      .where("id", "=", sessionId)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  },
})
