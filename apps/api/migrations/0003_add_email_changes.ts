import type { Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // One pending change per User; no unique index on new_email, users.email settles a race for one address (D22).
  await database.schema
    .createTable("email_changes")
    .addColumn("user_id", "uuid", (column) => column.primaryKey().references("users.id").onDelete("cascade"))
    .addColumn("new_email", "text", (column) => column.notNull())
    .addColumn("code_hash", "text", (column) => column.notNull())
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .addColumn("attempts", "integer", (column) => column.notNull().defaultTo(0))
    .execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("email_changes").execute()
}
