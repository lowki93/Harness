import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { NotificationRepository } from "../../../src/notifications/repositories/notification-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface NotificationRepositoryPair {
  readonly userRepository: UserRepository
  readonly notificationRepository: NotificationRepository
}

const minute = (index: number) => new Date(Date.UTC(2026, 0, 1, 10, index))

// Every test creates its own users, so a shared database needs no cleanup.
export const describeNotificationRepositoryContract = (name: string, createRepositories: () => NotificationRepositoryPair) => {
  describe(`${name} NotificationRepository`, () => {
    const createUser = async ({ userRepository }: NotificationRepositoryPair) => {
      const user = await userRepository.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now: minute(0) })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      return user.id
    }

    const signIn = (repositories: NotificationRepositoryPair, userId: string, index: number, deviceLabel: string | null = "Chrome on macOS") =>
      repositories.notificationRepository.create({
        userId,
        type: "new_sign_in",
        deviceLabel,
        actorDeviceLabel: null,
        createdAt: minute(index),
      })

    test("create answers the stored notification, unread, with its fields", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      const created = await repositories.notificationRepository.create({
        userId,
        type: "device_logged_out",
        deviceLabel: "Firefox on Linux",
        actorDeviceLabel: "Chrome on macOS",
        createdAt: minute(5),
      })

      expect(created.id).toBeString()
      expect(created).toMatchObject({
        type: "device_logged_out",
        deviceLabel: "Firefox on Linux",
        actorDeviceLabel: "Chrome on macOS",
        createdAt: minute(5),
        read: false,
      })
    })

    test("create keeps null device labels", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      const created = await signIn(repositories, userId, 1, null)

      expect(created.deviceLabel).toBeNull()
      expect(created.actorDeviceLabel).toBeNull()
    })

    test("listNewest answers the newest notifications first and stops at the limit", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      for (const index of [3, 1, 5, 2, 4]) await signIn(repositories, userId, index)

      const listed = await repositories.notificationRepository.listNewest(userId, 3)

      expect(listed.map((item) => item.createdAt)).toEqual([minute(5), minute(4), minute(3)])
    })

    test("countUnread counts every unread notification of the user, whatever the list limit", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      for (let index = 1; index <= 7; index += 1) await signIn(repositories, userId, index)

      expect(await repositories.notificationRepository.countUnread(userId)).toBe(7)
    })

    test("markAllRead marks the user's notifications read, answers how many changed and is idempotent", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      for (let index = 1; index <= 3; index += 1) await signIn(repositories, userId, index)

      const first = await repositories.notificationRepository.markAllRead(userId, minute(30))
      const second = await repositories.notificationRepository.markAllRead(userId, minute(31))

      expect(first).toBe(3)
      expect(second).toBe(0)
      expect(await repositories.notificationRepository.countUnread(userId)).toBe(0)
      const listed = await repositories.notificationRepository.listNewest(userId, 10)
      expect(listed.every((item) => item.read)).toBe(true)
    })

    test("a notification created after markAllRead is unread again", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      await signIn(repositories, userId, 1)
      await repositories.notificationRepository.markAllRead(userId, minute(2))

      await signIn(repositories, userId, 3)

      expect(await repositories.notificationRepository.countUnread(userId)).toBe(1)
    })

    test("one user never lists, counts or marks another user's notifications", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await signIn(repositories, userId, 1)
      await signIn(repositories, strangerId, 2)

      await repositories.notificationRepository.markAllRead(userId, minute(3))

      expect(await repositories.notificationRepository.listNewest(userId, 10)).toHaveLength(1)
      expect(await repositories.notificationRepository.countUnread(userId)).toBe(0)
      expect(await repositories.notificationRepository.countUnread(strangerId)).toBe(1)
      expect((await repositories.notificationRepository.listNewest(strangerId, 10))[0]?.read).toBe(false)
    })

    test("deleting the user deletes their notifications and leaves other users' alone", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await signIn(repositories, userId, 1)
      await signIn(repositories, strangerId, 2)

      await repositories.userRepository.deleteById(userId)

      expect(await repositories.notificationRepository.listNewest(userId, 10)).toHaveLength(0)
      expect(await repositories.notificationRepository.countUnread(userId)).toBe(0)
      expect(await repositories.notificationRepository.countUnread(strangerId)).toBe(1)
    })
  })
}
