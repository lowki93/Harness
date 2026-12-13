import { randomUUID } from "node:crypto"

import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { SessionRepository } from "../repositories/session-repository"

export const createSessionDatabase = (database: Kysely<Database>): SessionRepository => ({
  create: async ({ userId, tokenHash, now, expectedPasswordHash, deviceLabel }) => {
    // One statement: the session exists only if the user still holds the checked password hash. `for share` locks the
    // user row, so the insert waits for an in-flight password change and re-checks the hash once it commits.
    const sessionId = randomUUID()
    const result = await sql<{ id: string }>`
      insert into user_sessions (id, user_id, token_hash, created_at, last_used_at, device_label)
      select ${sessionId}, ${userId}, ${tokenHash}, ${now}, ${now}, ${deviceLabel}
      where exists (select 1 from users where id = ${userId} and password_hash = ${expectedPasswordHash} for share)
      returning id
    `.execute(database)
    return result.rows[0]?.id
  },

  findByTokenHash: async (tokenHash) => {
    const row = await database
      .selectFrom("user_sessions")
      .innerJoin("users", "users.id", "user_sessions.user_id")
      .select(["user_sessions.id", "user_sessions.user_id", "users.email", "user_sessions.device_label", "user_sessions.last_used_at"])
      .where("user_sessions.token_hash", "=", tokenHash)
      .executeTakeFirst()
    return row === undefined
      ? undefined
      : { sessionId: row.id, userId: row.user_id, email: row.email, deviceLabel: row.device_label, lastUsedAt: row.last_used_at }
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
    const rows = await database
      .deleteFrom("user_sessions")
      .where("user_id", "=", userId)
      .where("id", "!=", keepSessionId)
      .returning(["id", "device_label"])
      .execute()
    return rows.map((row) => ({ sessionId: row.id, deviceLabel: row.device_label }))
  },

  deleteForUser: async (userId, sessionId) => {
    const row = await database
      .deleteFrom("user_sessions")
      .where("user_id", "=", userId)
      .where("id", "=", sessionId)
      .returning(["id", "device_label"])
      .executeTakeFirst()
    return row === undefined ? undefined : { sessionId: row.id, deviceLabel: row.device_label }
  },
})
