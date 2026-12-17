import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { UserRepository } from "../../../src/identity/repositories/user-repository"
import type { NewStravaConnection } from "../../../src/strava/domain/strava-connection"
import type { StravaConnectionRepository } from "../../../src/strava/repositories/strava-connection-repository"

export interface StravaConnectionRepositoryPair {
  readonly userRepository: UserRepository
  readonly stravaConnectionRepository: StravaConnectionRepository
}

const at = new Date("2026-01-01T00:00:00.000Z")

const connection = (userId: string, overrides: Partial<NewStravaConnection> = {}): NewStravaConnection => ({
  userId,
  athleteId: "9001",
  accessToken: "v1.sealed-access",
  refreshToken: "v1.sealed-refresh",
  expiresAt: new Date("2026-01-01T06:00:00.000Z"),
  scope: "activity:read_all,activity:write",
  now: at,
  ...overrides,
})

// Every test creates its own users, so a shared database needs no cleanup.
export const describeStravaConnectionRepositoryContract = (name: string, createRepositories: () => StravaConnectionRepositoryPair) => {
  describe(`${name} StravaConnectionRepository`, () => {
    const createUser = async ({ userRepository }: StravaConnectionRepositoryPair) => {
      const user = await userRepository.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now: new Date() })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      return user.id
    }

    test("a user with no connection reads undefined", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeUndefined()
    })

    test("upsert stores the connection and findByUserId reads it back", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      await repositories.stravaConnectionRepository.upsert(connection(userId))

      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toEqual({
        userId,
        athleteId: "9001",
        accessToken: "v1.sealed-access",
        refreshToken: "v1.sealed-refresh",
        expiresAt: new Date("2026-01-01T06:00:00.000Z"),
        scope: "activity:read_all,activity:write",
        createdAt: at,
        updatedAt: at,
      })
    })

    test("upsert again keeps one row per user, replaces the tokens and keeps the creation date", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))
      const later = new Date("2026-01-01T07:00:00.000Z")

      await repositories.stravaConnectionRepository.upsert(
        connection(userId, { athleteId: "9002", accessToken: "v1.new-access", refreshToken: "v1.new-refresh", now: later }),
      )

      const stored = await repositories.stravaConnectionRepository.findByUserId(userId)
      expect(stored?.athleteId).toBe("9002")
      expect(stored?.accessToken).toBe("v1.new-access")
      expect(stored?.refreshToken).toBe("v1.new-refresh")
      expect(stored?.createdAt).toEqual(at)
      expect(stored?.updatedAt).toEqual(later)
    })

    test("two users may link the same athlete and never see each other's connection", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)

      await repositories.stravaConnectionRepository.upsert(connection(userId))
      await repositories.stravaConnectionRepository.upsert(connection(strangerId, { accessToken: "v1.other" }))

      expect((await repositories.stravaConnectionRepository.findByUserId(userId))?.accessToken).toBe("v1.sealed-access")
      expect((await repositories.stravaConnectionRepository.findByUserId(strangerId))?.accessToken).toBe("v1.other")
    })

    test("deleteByUserId removes only that user's row and is idempotent", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))
      await repositories.stravaConnectionRepository.upsert(connection(strangerId))

      const removed = await repositories.stravaConnectionRepository.deleteByUserId(userId)
      const again = await repositories.stravaConnectionRepository.deleteByUserId(userId)

      expect(removed?.userId).toBe(userId)
      expect(removed?.refreshToken).toBe("v1.sealed-refresh")
      expect(again).toBeUndefined()
      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeUndefined()
      expect(await repositories.stravaConnectionRepository.findByUserId(strangerId)).toBeDefined()
    })

    test("replaceTokens swaps the pair only while the row still holds the refresh token that was read", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))
      const later = new Date("2026-01-01T07:00:00.000Z")
      const replacement = {
        userId,
        accessToken: "v1.new-access",
        refreshToken: "v1.new-refresh",
        expiresAt: new Date("2026-01-01T12:00:00.000Z"),
        now: later,
      }

      expect(await repositories.stravaConnectionRepository.replaceTokens({ ...replacement, previousRefreshToken: "v1.other" })).toBe(false)
      expect((await repositories.stravaConnectionRepository.findByUserId(userId))?.refreshToken).toBe("v1.sealed-refresh")

      expect(await repositories.stravaConnectionRepository.replaceTokens({ ...replacement, previousRefreshToken: "v1.sealed-refresh" })).toBe(true)

      const stored = await repositories.stravaConnectionRepository.findByUserId(userId)
      expect(stored?.accessToken).toBe("v1.new-access")
      expect(stored?.refreshToken).toBe("v1.new-refresh")
      expect(stored?.expiresAt).toEqual(replacement.expiresAt)
      expect(stored?.athleteId).toBe("9001")
      expect(stored?.createdAt).toEqual(at)
      expect(stored?.updatedAt).toEqual(later)
    })

    test("replaceTokens never creates a row: none after a delete, none for a removed user", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const removedId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))
      await repositories.stravaConnectionRepository.upsert(connection(removedId))
      await repositories.stravaConnectionRepository.deleteByUserId(userId)
      await repositories.userRepository.deleteById(removedId)
      const replacement = { accessToken: "v1.new-access", refreshToken: "v1.new-refresh", expiresAt: at, now: at, previousRefreshToken: "v1.sealed-refresh" }

      expect(await repositories.stravaConnectionRepository.replaceTokens({ userId, ...replacement })).toBe(false)
      expect(await repositories.stravaConnectionRepository.replaceTokens({ userId: removedId, ...replacement })).toBe(false)

      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeUndefined()
      expect(await repositories.stravaConnectionRepository.findByUserId(removedId)).toBeUndefined()
    })

    test("deleteByRefreshToken removes the row only while it holds that refresh token", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))

      expect(await repositories.stravaConnectionRepository.deleteByRefreshToken({ userId, refreshToken: "v1.older" })).toBe(false)
      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeDefined()

      expect(await repositories.stravaConnectionRepository.deleteByRefreshToken({ userId, refreshToken: "v1.sealed-refresh" })).toBe(true)
      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeUndefined()
      expect(await repositories.stravaConnectionRepository.deleteByRefreshToken({ userId, refreshToken: "v1.sealed-refresh" })).toBe(false)
    })

    test("deleteByRefreshToken never removes another user's row", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))

      expect(await repositories.stravaConnectionRepository.deleteByRefreshToken({ userId: strangerId, refreshToken: "v1.sealed-refresh" })).toBe(false)

      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeDefined()
    })

    test("deleting the user deletes their connection and leaves other users' alone", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await repositories.stravaConnectionRepository.upsert(connection(userId))
      await repositories.stravaConnectionRepository.upsert(connection(strangerId))

      await repositories.userRepository.deleteById(userId)

      expect(await repositories.stravaConnectionRepository.findByUserId(userId)).toBeUndefined()
      expect(await repositories.stravaConnectionRepository.findByUserId(strangerId)).toBeDefined()
    })
  })
}
