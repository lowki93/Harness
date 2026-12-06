import type { Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // Username is stored lower-case; the named unique constraint is how the adapter tells it from the email index (D23).
  await database.schema.alterTable("users").addColumn("username", "text").execute()
  await database.schema.alterTable("users").addUniqueConstraint("users_username_key", ["username"]).execute()
  await database.schema.alterTable("users").addColumn("full_name", "text").execute()
  await database.schema.alterTable("users").addColumn("avatar_key", "text").execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.alterTable("users").dropColumn("avatar_key").execute()
  await database.schema.alterTable("users").dropColumn("full_name").execute()
  await database.schema.alterTable("users").dropColumn("username").execute()
}
