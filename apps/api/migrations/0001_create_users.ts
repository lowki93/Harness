import { sql, type Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  await database.schema
    .createTable("users")
    .addColumn("id", "uuid", (column) => column.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("email", "text", (column) => column.notNull().unique())
    .addColumn("password_hash", "text", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await database.schema
    .createTable("user_sessions")
    .addColumn("id", "uuid", (column) => column.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("user_id", "uuid", (column) =>
      column.notNull().references("users.id").onDelete("cascade"),
    )
    .addColumn("token_hash", "text", (column) => column.notNull().unique())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("last_used_at", "timestamptz", (column) => column.notNull())
    .execute()

  await database.schema.createIndex("user_sessions_user_id_index").on("user_sessions").column("user_id").execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("user_sessions").execute()
  await database.schema.dropTable("users").execute()
}
