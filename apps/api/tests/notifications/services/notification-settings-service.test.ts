import { describe, expect, test } from "bun:test"

import type { NotificationSettings } from "../../../src/notifications/domain/notification-settings"
import { createNotificationSettingsService } from "../../../src/notifications/services/notification-settings-service"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"

const userId = "11111111-1111-4111-8111-111111111111"
const otherUserId = "22222222-2222-4222-8222-222222222222"

const allOn: NotificationSettings = {
  newSignIn: { email: true, push: true },
  deviceLoggedOut: { email: true, push: true },
}

const setup = () => {
  const repositories = createInMemoryRepositories()
  const service = createNotificationSettingsService({ settings: repositories.notificationSettingsRepository })
  return { service, repositories }
}

describe("NotificationSettingsService.get", () => {
  test("answers every switch on for a user with no opt-out row (AC15)", async () => {
    const { service } = setup()

    expect(await service.get(userId)).toEqual(allOn)
  })
})

describe("NotificationSettingsService.update", () => {
  test("saves the full matrix and answers it, and a later get returns it (AC16)", async () => {
    const { service } = setup()
    const matrix: NotificationSettings = {
      newSignIn: { email: false, push: true },
      deviceLoggedOut: { email: true, push: false },
    }

    expect(await service.update(userId, matrix)).toEqual(matrix)
    expect(await service.get(userId)).toEqual(matrix)
  })

  test("stores only the switched-off cells", async () => {
    const { service, repositories } = setup()

    await service.update(userId, { newSignIn: { email: false, push: true }, deviceLoggedOut: { email: true, push: true } })

    expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([
      { type: "new_sign_in", channel: "email" },
    ])
  })

  test("switching everything back on leaves no row", async () => {
    const { service, repositories } = setup()
    await service.update(userId, { newSignIn: { email: false, push: false }, deviceLoggedOut: { email: false, push: false } })

    await service.update(userId, allOn)

    expect(await repositories.notificationSettingsRepository.listOptOuts(userId)).toEqual([])
    expect(await service.get(userId)).toEqual(allOn)
  })

  test("never touches another user's matrix", async () => {
    const { service } = setup()
    const off: NotificationSettings = { newSignIn: { email: false, push: false }, deviceLoggedOut: { email: false, push: false } }
    await service.update(otherUserId, off)

    await service.update(userId, allOn)

    expect(await service.get(otherUserId)).toEqual(off)
  })
})
