import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { StravaConnectionRepository } from "../repositories/strava-connection-repository"

export const createStravaConnectionDatabase = (database: Kysely<Database>): StravaConnectionRepository => ({
  upsert: async ({ userId, athleteId, accessToken, refreshToken, expiresAt, scope, now }) => {
    await database
      .insertInto("strava_connections")
      .values({
        user_id: userId,
        athlete_id: athleteId,
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
        scope,
        created_at: now,
        updated_at: now,
      })
      .onConflict((conflict) =>
        conflict
          .column("user_id")
          .doUpdateSet({ athlete_id: athleteId, access_token: accessToken, refresh_token: refreshToken, expires_at: expiresAt, scope, updated_at: now }),
      )
      .execute()
  },

  replaceTokens: async ({ userId, previousRefreshToken, accessToken, refreshToken, expiresAt, now }) => {
    const result = await database
      .updateTable("strava_connections")
      .set({ access_token: accessToken, refresh_token: refreshToken, expires_at: expiresAt, updated_at: now })
      .where("user_id", "=", userId)
      .where("refresh_token", "=", previousRefreshToken)
      .executeTakeFirst()
    return result.numUpdatedRows > 0n
  },

  findByUserId: async (userId) => {
    const row = await database.selectFrom("strava_connections").selectAll().where("user_id", "=", userId).executeTakeFirst()
    if (row === undefined) return undefined
    return {
      userId: row.user_id,
      athleteId: row.athlete_id,
      accessToken: row.access_token,
      refreshToken: row.refresh_token,
      expiresAt: row.expires_at,
      scope: row.scope,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }
  },

  deleteByUserId: async (userId) => {
    await database.deleteFrom("strava_connections").where("user_id", "=", userId).execute()
  },
  deleteByRefreshToken: async ({ userId, refreshToken }) => {
    const result = await database
      .deleteFrom("strava_connections")
      .where("user_id", "=", userId)
      .where("refresh_token", "=", refreshToken)
      .executeTakeFirst()
    return result.numDeletedRows > 0n
  },
})
