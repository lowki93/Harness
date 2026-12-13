import { randomUUID } from "node:crypto"

import type { Kysely, Selectable } from "kysely"

import type { Database } from "../../shared/database"
import { isNotificationType, type Notification } from "../domain/notification"
import type { NotificationRepository } from "../repositories/notification-repository"

type Row = Selectable<Database["notifications"]>

const toNotification = (row: Row): Notification => {
  if (!isNotificationType(row.type)) throw new Error(`Unknown notification type stored: ${row.type}`)
  return {
    id: row.id,
    type: row.type,
    deviceLabel: row.device_label,
    actorDeviceLabel: row.actor_device_label,
    createdAt: row.created_at,
    read: row.read_at !== null,
  }
}

export const createNotificationDatabase = (database: Kysely<Database>): NotificationRepository => ({
  create: async ({ userId, type, deviceLabel, actorDeviceLabel, createdAt }) => {
    const row = await database
      .insertInto("notifications")
      .values({
        id: randomUUID(),
        user_id: userId,
        type,
        device_label: deviceLabel,
        actor_device_label: actorDeviceLabel,
        created_at: createdAt,
      })
      .returningAll()
      .executeTakeFirstOrThrow()
    return toNotification(row)
  },

  listNewest: async (userId, limit) => {
    const rows = await database
      .selectFrom("notifications")
      .selectAll()
      .where("user_id", "=", userId)
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .limit(limit)
      .execute()
    return rows.map(toNotification)
  },

  countUnread: async (userId) => {
    const row = await database
      .selectFrom("notifications")
      .select((builder) => builder.fn.countAll<string>().as("unread"))
      .where("user_id", "=", userId)
      .where("read_at", "is", null)
      .executeTakeFirstOrThrow()
    return Number(row.unread)
  },

  markAllRead: async (userId, now) => {
    const result = await database
      .updateTable("notifications")
      .set({ read_at: now })
      .where("user_id", "=", userId)
      .where("read_at", "is", null)
      .executeTakeFirst()
    return Number(result.numUpdatedRows)
  },
})
