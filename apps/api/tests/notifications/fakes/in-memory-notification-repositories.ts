import { randomUUID } from "node:crypto"

import type { Notification } from "../../../src/notifications/domain/notification"
import type { NotificationRepository } from "../../../src/notifications/repositories/notification-repository"

interface NotificationRecord extends Notification {
  readonly userId: string
}

// `onUserRemoved` lets the users table tell this double when a user goes, like ON DELETE CASCADE (AC30).
export const createInMemoryNotificationRepository = (
  onUserRemoved: (listener: (userId: string) => void) => void,
): NotificationRepository => {
  const records: NotificationRecord[] = []
  const readAt = new Map<string, Date>()

  onUserRemoved((userId) => {
    for (let index = records.length - 1; index >= 0; index -= 1) {
      if (records[index]?.userId === userId) records.splice(index, 1)
    }
  })

  const view = ({ userId: _userId, ...notification }: NotificationRecord): Notification => ({
    ...notification,
    read: readAt.has(notification.id),
  })

  return {
    create: async ({ userId, type, deviceLabel, actorDeviceLabel, createdAt }) => {
      const record: NotificationRecord = { id: randomUUID(), userId, type, deviceLabel, actorDeviceLabel, createdAt, read: false }
      records.push(record)
      return view(record)
    },
    listNewest: async (userId, limit) =>
      records
        .filter((record) => record.userId === userId)
        .map((record, index) => ({ record, index }))
        // Newest first; the later insert wins a tie, like the id tie-break of the Kysely adapter.
        .sort((left, right) => right.record.createdAt.getTime() - left.record.createdAt.getTime() || right.index - left.index)
        .slice(0, limit)
        .map(({ record }) => view(record)),
    countUnread: async (userId) => records.filter((record) => record.userId === userId && !readAt.has(record.id)).length,
    markAllRead: async (userId, now) => {
      let changed = 0
      for (const record of records) {
        if (record.userId === userId && !readAt.has(record.id)) {
          readAt.set(record.id, now)
          changed += 1
        }
      }
      return changed
    },
  }
}
