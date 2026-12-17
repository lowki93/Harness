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
    replaceTokens: async ({ userId, previousRefreshToken, accessToken, refreshToken, expiresAt, now }) => {
      const existing = byUser.get(userId)
      if (existing === undefined || existing.refreshToken !== previousRefreshToken) return false
      byUser.set(userId, { ...existing, accessToken, refreshToken, expiresAt, updatedAt: now })
      return true
    },
    findByUserId: async (userId) => byUser.get(userId),
    deleteByUserId: async (userId) => {
      const existing = byUser.get(userId)
      byUser.delete(userId)
      return existing
    },
    deleteByRefreshToken: async ({ userId, refreshToken }) => {
      if (byUser.get(userId)?.refreshToken !== refreshToken) return false
      return byUser.delete(userId)
    },
  }
}
