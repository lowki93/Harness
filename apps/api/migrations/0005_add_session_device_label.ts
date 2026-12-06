import type { Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // Only a short label derived from the User-Agent is stored, never the raw header (D14). Null for older sessions.
  await database.schema.alterTable("user_sessions").addColumn("device_label", "text").execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.alterTable("user_sessions").dropColumn("device_label").execute()
}
