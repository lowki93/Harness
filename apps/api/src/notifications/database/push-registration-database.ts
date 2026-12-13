import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { PushRegistrationRepository } from "../repositories/push-registration-repository"

export const createPushRegistrationDatabase = (database: Kysely<Database>): PushRegistrationRepository => ({
  upsert: async ({ sessionId, userId, token, now }) =>
    database.transaction().execute(async (transaction) => {
      // The share lock holds the session while the token is written: a log out that commits first leaves nothing to
      // register for, one that waits cascades the new row away. Matching the owner keeps the composite foreign key true.
      const session = await transaction
        .selectFrom("user_sessions")
        .select("id")
        .where("id", "=", sessionId)
        .where("user_id", "=", userId)
        .forShare()
        .executeTakeFirst()
      if (session === undefined) return false
      await transaction.deleteFrom("push_registrations").where("token", "=", token).where("session_id", "!=", sessionId).execute()
      await transaction
        .insertInto("push_registrations")
        .values({ session_id: sessionId, user_id: userId, token, created_at: now })
        .onConflict((conflict) => conflict.column("session_id").doUpdateSet({ token, created_at: now }))
        .execute()
      return true
    }),

  remove: async (sessionId) => {
    await database.deleteFrom("push_registrations").where("session_id", "=", sessionId).execute()
  },

  removeByToken: async (token) => {
    await database.deleteFrom("push_registrations").where("token", "=", token).execute()
  },

  listOthers: async (userId, exceptSessionId) => {
    const rows = await database
      .selectFrom("push_registrations")
      .select(["session_id", "token"])
      .where("user_id", "=", userId)
      .where("session_id", "!=", exceptSessionId)
      .execute()
    return rows.map((row) => ({ sessionId: row.session_id, token: row.token }))
  },
})
