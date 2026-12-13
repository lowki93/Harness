import { sql, type Kysely } from "kysely"

export const up = async (database: Kysely<unknown>) => {
  // A notification of a User, kept until the User is deleted (D14). `read_at` null means unread.
  await database.schema
    .createTable("notifications")
    .addColumn("id", "uuid", (column) => column.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("user_id", "uuid", (column) => column.notNull().references("users.id").onDelete("cascade"))
    .addColumn("type", "text", (column) => column.notNull())
    .addColumn("device_label", "text")
    .addColumn("actor_device_label", "text")
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("read_at", "timestamptz")
    .execute()
  await database.schema
    .createIndex("notifications_user_id_created_at_index")
    .on("notifications")
    .expression(sql`user_id, created_at desc`)
    .execute()

  // Only the switched-off cells are stored, so every switch is on without a backfill (D20).
  await database.schema
    .createTable("notification_opt_outs")
    .addColumn("user_id", "uuid", (column) => column.notNull().references("users.id").onDelete("cascade"))
    .addColumn("type", "text", (column) => column.notNull())
    .addColumn("channel", "text", (column) => column.notNull())
    .addPrimaryKeyConstraint("notification_opt_outs_pkey", ["user_id", "type", "channel"])
    .execute()

  // One push token per session: every way a session ends drops its token with it (AC25).
  // The composite foreign key ties a registration to the User who owns the session, so the two can never disagree.
  await database.schema
    .alterTable("user_sessions")
    .addUniqueConstraint("user_sessions_id_user_id_unique", ["id", "user_id"])
    .execute()
  await database.schema
    .createTable("push_registrations")
    .addColumn("session_id", "uuid", (column) => column.primaryKey())
    .addColumn("user_id", "uuid", (column) => column.notNull())
    .addColumn("token", "text", (column) => column.notNull().unique())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addForeignKeyConstraint(
      "push_registrations_session_id_user_id_fkey",
      ["session_id", "user_id"],
      "user_sessions",
      ["id", "user_id"],
      (constraint) => constraint.onDelete("cascade"),
    )
    .execute()
  await database.schema.createIndex("push_registrations_user_id_index").on("push_registrations").column("user_id").execute()
}

export const down = async (database: Kysely<unknown>) => {
  await database.schema.dropTable("push_registrations").execute()
  await database.schema.alterTable("user_sessions").dropConstraint("user_sessions_id_user_id_unique").execute()
  await database.schema.dropTable("notification_opt_outs").execute()
  await database.schema.dropTable("notifications").execute()
}
