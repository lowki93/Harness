import type { Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // A User's Strava link (D5): at most one, gone with the User. Both tokens are ciphertext (D23).
  // athlete_id is not unique: the same athlete may be linked by two Users (D16).
  await database.schema
    .createTable("strava_connections")
    .addColumn("user_id", "uuid", (column) => column.primaryKey().references("users.id").onDelete("cascade"))
    .addColumn("athlete_id", "text", (column) => column.notNull())
    .addColumn("access_token", "text", (column) => column.notNull())
    .addColumn("refresh_token", "text", (column) => column.notNull())
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .addColumn("scope", "text", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("updated_at", "timestamptz", (column) => column.notNull())
    .execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("strava_connections").execute()
}
