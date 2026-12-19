import { sql, type Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // A User's passkeys (D6, D25): any number up to the cap, each named, all gone with the User. The credential id is unique
  // across Users; only the public key is stored.
  await database.schema
    .createTable("user_passkeys")
    .addColumn("id", "uuid", (column) => column.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("user_id", "uuid", (column) => column.notNull().references("users.id").onDelete("cascade"))
    .addColumn("credential_id", "text", (column) => column.notNull().unique())
    .addColumn("public_key", "text", (column) => column.notNull())
    // uint32 does not fit an integer column.
    .addColumn("counter", "bigint", (column) => column.notNull().defaultTo(0))
    .addColumn("transports", sql`text[]`, (column) => column.notNull().defaultTo(sql`'{}'`))
    .addColumn("name", "text", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("last_used_at", "timestamptz")
    .execute()
  await database.schema.createIndex("user_passkeys_user_id_idx").on("user_passkeys").column("user_id").execute()

  // The pending second-factor step of a log in (D14, D25, D26): one row per User, shared across Worker isolates. The token,
  // email code and handoff code are stored as hashes only; it is bound to the password hash it was issued for.
  await database.schema
    .createTable("second_factor_steps")
    .addColumn("user_id", "uuid", (column) => column.primaryKey().references("users.id").onDelete("cascade"))
    .addColumn("token_hash", "text", (column) => column.notNull().unique())
    .addColumn("password_hash", "text", (column) => column.notNull())
    .addColumn("challenge", "text")
    .addColumn("code_hash", "text")
    .addColumn("handoff_code_hash", "text")
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .addColumn("attempts", "integer", (column) => column.notNull().defaultTo(0))
    .execute()

  // The registration challenge of a User adding a passkey (D25): one row per User, single use.
  await database.schema
    .createTable("passkey_registrations")
    .addColumn("user_id", "uuid", (column) => column.primaryKey().references("users.id").onDelete("cascade"))
    .addColumn("challenge", "text", (column) => column.notNull())
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("passkey_registrations").execute()
  await database.schema.dropTable("second_factor_steps").execute()
  await database.schema.dropTable("user_passkeys").execute()
}
