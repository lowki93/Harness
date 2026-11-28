import { sql, type Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  await database.schema
    .createTable("accounts")
    .addColumn("id", "uuid", (column) => column.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("email", "text", (column) => column.notNull().unique())
    .addColumn("password_hash", "text", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await database.schema
    .createTable("account_sessions")
    .addColumn("id", "uuid", (column) => column.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("account_id", "uuid", (column) =>
      column.notNull().references("accounts.id").onDelete("cascade"),
    )
    .addColumn("token_hash", "text", (column) => column.notNull().unique())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("last_used_at", "timestamptz", (column) => column.notNull())
    .execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("account_sessions").execute()
  await database.schema.dropTable("accounts").execute()
}
