import type { StravaConnection } from "../../../src/strava/domain/strava-connection"
import type { StravaConnectionRepository } from "../../../src/strava/repositories/strava-connection-repository"

// `onUserRemoved` lets the users table tell this double when a user goes, like ON DELETE CASCADE (AC19).
export const createInMemoryStravaConnectionRepository = (
  onUserRemoved: (listener: (userId: string) => void) => void,
): StravaConnectionRepository => {
  const byUser = new Map<string, StravaConnection>()
  onUserRemoved((userId) => void byUser.delete(userId))

  return {
    upsert: async ({ now, ...connection }) => {
      const existing = byUser.get(connection.userId)
      byUser.set(connection.userId, { ...connection, createdAt: existing?.createdAt ?? now, updatedAt: now })
    },
    findByUserId: async (userId) => byUser.get(userId),
    deleteByUserId: async (userId) => void byUser.delete(userId),
  }
}
