import { randomUUID } from "node:crypto"

import type { Notification } from "../../../src/notifications/domain/notification"
import type { OptOut } from "../../../src/notifications/domain/notification-settings"
import type { NotificationRepository } from "../../../src/notifications/repositories/notification-repository"
import type { NotificationSettingsRepository } from "../../../src/notifications/repositories/notification-settings-repository"
import type { PushRegistrationRepository } from "../../../src/notifications/repositories/push-registration-repository"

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

// Same cascade as the notifications double: the opt-outs go with their user (AC30).
export const createInMemoryNotificationSettingsRepository = (
  onUserRemoved: (listener: (userId: string) => void) => void,
): NotificationSettingsRepository => {
  const optOutsByUser = new Map<string, readonly OptOut[]>()
  onUserRemoved((userId) => void optOutsByUser.delete(userId))

  return {
    listOptOuts: async (userId) => optOutsByUser.get(userId) ?? [],
    replaceOptOuts: async (userId, optOuts) => {
      if (optOuts.length === 0) optOutsByUser.delete(userId)
      else optOutsByUser.set(userId, [...optOuts])
    },
  }
}

// A registration lives with its session, like the composite foreign key with ON DELETE CASCADE (AC25): the identity
// double tells this one when a session goes (a user going takes its sessions first), and `sessionOf` answers who owns a
// live session and when it was last used.
export const createInMemoryPushRegistrationRepository = ({
  sessionOf,
  onSessionRemoved,
}: {
  readonly sessionOf: (sessionId: string) => { readonly userId: string; readonly lastUsedAt: Date } | undefined
  readonly onSessionRemoved: (listener: (sessionId: string) => void) => void
}): PushRegistrationRepository => {
  const bySession = new Map<string, { readonly userId: string; readonly token: string }>()
  onSessionRemoved((sessionId) => void bySession.delete(sessionId))

  return {
    upsert: async ({ sessionId, userId, token }) => {
      if (sessionOf(sessionId)?.userId !== userId) return false
      for (const [otherSessionId, other] of bySession) if (other.token === token && otherSessionId !== sessionId) bySession.delete(otherSessionId)
      bySession.set(sessionId, { userId, token })
      return true
    },
    remove: async (sessionId) => void bySession.delete(sessionId),
    removeByToken: async (token) => {
      for (const [sessionId, registration] of bySession) if (registration.token === token) bySession.delete(sessionId)
    },
    listOthers: async (userId, exceptSessionId, activeSince) =>
      [...bySession]
        .filter(
          ([sessionId, registration]) =>
            registration.userId === userId &&
            sessionId !== exceptSessionId &&
            (sessionOf(sessionId)?.lastUsedAt ?? new Date(0)) >= activeSince,
        )
        .map(([sessionId, registration]) => ({ sessionId, token: registration.token })),
  }
}
