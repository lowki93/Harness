import { sql, type Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  await database.schema.alterTable("users").addColumn("email_verified_at", "timestamptz").execute()
  // Users from before verification existed are trusted as verified (D3).
  await sql`update users set email_verified_at = now()`.execute(database)

  await database.schema
    .createTable("email_verifications")
    .addColumn("user_id", "uuid", (column) => column.primaryKey().references("users.id").onDelete("cascade"))
    .addColumn("token_hash", "text", (column) => column.notNull().unique())
    .addColumn("code_hash", "text", (column) => column.notNull())
    .addColumn("password_hash", "text", (column) => column.notNull())
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .addColumn("attempts", "integer", (column) => column.notNull().defaultTo(0))
    .execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("email_verifications").execute()
  await database.schema.alterTable("users").dropColumn("email_verified_at").execute()
}
