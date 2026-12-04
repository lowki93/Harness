import type { Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // One pending reset per User; only the SHA-256 of the token and of the code is stored (D15).
  await database.schema
    .createTable("password_resets")
    .addColumn("user_id", "uuid", (column) => column.primaryKey().references("users.id").onDelete("cascade"))
    .addColumn("token_hash", "text", (column) => column.notNull().unique())
    .addColumn("code_hash", "text", (column) => column.notNull())
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .addColumn("attempts", "integer", (column) => column.notNull().defaultTo(0))
    .execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("password_resets").execute()
}
