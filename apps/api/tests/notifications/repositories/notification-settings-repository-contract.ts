import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { UserRepository } from "../../../src/identity/repositories/user-repository"
import type { OptOut } from "../../../src/notifications/domain/notification-settings"
import type { NotificationSettingsRepository } from "../../../src/notifications/repositories/notification-settings-repository"

export interface NotificationSettingsRepositoryPair {
  readonly userRepository: UserRepository
  readonly notificationSettingsRepository: NotificationSettingsRepository
}

const signInEmail: OptOut = { type: "new_sign_in", channel: "email" }
const signInPush: OptOut = { type: "new_sign_in", channel: "push" }
const loggedOutEmail: OptOut = { type: "device_logged_out", channel: "email" }

const sorted = (optOuts: readonly OptOut[]) =>
  [...optOuts].sort((left, right) => `${left.type}/${left.channel}`.localeCompare(`${right.type}/${right.channel}`))

// Every test creates its own users, so a shared database needs no cleanup.
export const describeNotificationSettingsRepositoryContract = (
  name: string,
  createRepositories: () => NotificationSettingsRepositoryPair,
) => {
  describe(`${name} NotificationSettingsRepository`, () => {
    const createUser = async ({ userRepository }: NotificationSettingsRepositoryPair) => {
      const user = await userRepository.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now: new Date() })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      return user.id
    }

    test("a user with no row has no opt-out", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([])
    })

    test("replaceOptOuts stores exactly the given cells", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail, loggedOutEmail])

      expect(sorted(await repositories.notificationSettingsRepository.listOptOuts(userId))).toEqual(
        sorted([signInEmail, loggedOutEmail]),
      )
    })

    test("replaceOptOuts replaces the previous set and an empty set switches everything back on", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail, signInPush])

      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail, loggedOutEmail])
      expect(sorted(await repositories.notificationSettingsRepository.listOptOuts(userId))).toEqual(
        sorted([signInEmail, loggedOutEmail]),
      )

      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [])
      expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([])
    })

    test("saving the same set twice is idempotent", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)

      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail])
      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail])

      expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([signInEmail])
    })

    test("one user never reads or changes another user's opt-outs", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await repositories.notificationSettingsRepository.replaceOptOuts(strangerId, [loggedOutEmail])

      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail])

      expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([signInEmail])
      expect(await repositories.notificationSettingsRepository.listOptOuts(strangerId)).toEqual([loggedOutEmail])
    })

    test("deleting the user deletes their opt-outs and leaves other users' alone", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      await repositories.notificationSettingsRepository.replaceOptOuts(userId, [signInEmail])
      await repositories.notificationSettingsRepository.replaceOptOuts(strangerId, [signInPush])

      await repositories.userRepository.deleteById(userId)

      expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([])
      expect(await repositories.notificationSettingsRepository.listOptOuts(strangerId)).toEqual([signInPush])
    })
  })
}
