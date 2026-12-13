import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import type { OptOut } from "../../../src/notifications/domain/notification-settings"
import type { NotificationRepository } from "../../../src/notifications/repositories/notification-repository"
import type { NotificationSettingsRepository } from "../../../src/notifications/repositories/notification-settings-repository"
import type { Mailer } from "../../../src/shared/mailer"
import { createNotificationService } from "../../../src/notifications/services/notification-service"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer } from "../../shared/fakes/recording-mailer"

const start = new Date("2026-01-01T10:00:00Z")
const userId = "11111111-1111-4111-8111-111111111111"
const email = "ada@example.com"

let info: Mock<typeof console.info>
let error: Mock<typeof console.error>
beforeEach(() => {
  info = spyOn(console, "info").mockImplementation(() => {})
  error = spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  info.mockRestore()
  error.mockRestore()
})

const lines = (spy: Mock<typeof console.info>) => spy.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)

const appBaseUrl = "https://harness.example.com"

const build = (
  wrap: (inner: NotificationRepository) => NotificationRepository = (inner) => inner,
  options: {
    readonly wrapSettings?: (inner: NotificationSettingsRepository) => NotificationSettingsRepository
    readonly wrapMailer?: (inner: Mailer) => Mailer
  } = {},
) => {
  const repositories = createInMemoryRepositories()
  const recording = createRecordingMailer()
  // Background tasks the service started, so a test waits for them like the Worker's waitUntil does.
  const backgroundTasks: Promise<unknown>[] = []
  let current = start
  const service = createNotificationService({
    notifications: wrap(repositories.notificationRepository),
    settings: (options.wrapSettings ?? ((inner) => inner))(repositories.notificationSettingsRepository),
    mailer: (options.wrapMailer ?? ((inner) => inner))(recording.mailer),
    appBaseUrl,
    background: (task) => void backgroundTasks.push(task),
    now: () => current,
  })
  return {
    service,
    repositories,
    sent: recording.notificationEmails,
    backgroundTasks,
    settleBackground: async () => void (await Promise.all(backgroundTasks)),
    optOut: (...optOuts: readonly OptOut[]) => repositories.notificationSettingsRepository.replaceOptOuts(userId, optOuts),
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const signedIn = { userId, email, sessionId: "s1", deviceLabel: "Chrome on macOS", at: start }

describe("NotificationService.newSignIn", () => {
  test("creates one unread new_sign_in notification with the new Device label and time", async () => {
    const { service } = build()

    await service.newSignIn(signedIn)

    const list = await service.list(userId)
    expect(list.unreadCount).toBe(1)
    expect(list.items).toHaveLength(1)
    expect(list.items[0]).toMatchObject({
      type: "new_sign_in",
      deviceLabel: "Chrome on macOS",
      actorDeviceLabel: null,
      createdAt: start,
      read: false,
    })
  })

  test("logs notification_created with the user id and the type only", async () => {
    const { service } = build()

    await service.newSignIn(signedIn)

    const created = lines(info).find((line) => line["message"] === "notification_created")
    expect(created).toMatchObject({ user_id: userId, type: "new_sign_in" })
    const serialised = JSON.stringify(lines(info))
    expect(serialised).not.toContain(email)
    expect(serialised).not.toContain("Chrome on macOS")
  })
})

describe("NotificationService.devicesLoggedOut", () => {
  test("creates one device_logged_out notification per Device naming it and the acting Device", async () => {
    const { service } = build()

    await service.devicesLoggedOut({
      userId,
      email,
      actorSessionId: "s0",
      actorDeviceLabel: "Safari on iPhone",
      devices: [
        { sessionId: "s1", deviceLabel: "Chrome on macOS" },
        { sessionId: "s2", deviceLabel: null },
      ],
      at: start,
    })

    const { items, unreadCount } = await service.list(userId)
    expect(unreadCount).toBe(2)
    expect(items.map((item) => item.type)).toEqual(["device_logged_out", "device_logged_out"])
    expect(items.map((item) => item.deviceLabel ?? "none").sort()).toEqual(["Chrome on macOS", "none"])
    expect(items.every((item) => item.actorDeviceLabel === "Safari on iPhone")).toBe(true)
  })

  test("creates nothing for an empty Device list", async () => {
    const { service } = build()

    await service.devicesLoggedOut({ userId, email, actorSessionId: "s0", actorDeviceLabel: null, devices: [], at: start })

    expect((await service.list(userId)).items).toHaveLength(0)
  })
})

describe("NotificationService.list", () => {
  test("answers the 50 newest first and counts every unread notification", async () => {
    const { service, advance } = build()
    for (let index = 0; index < 55; index += 1) {
      await service.newSignIn({ ...signedIn, deviceLabel: `Device ${index}`, at: new Date(start.getTime() + index * 1000) })
      advance(1000)
    }

    const { items, unreadCount } = await service.list(userId)

    expect(items).toHaveLength(50)
    expect(unreadCount).toBe(55)
    expect(items[0]?.deviceLabel).toBe("Device 54")
    expect(items[49]?.deviceLabel).toBe("Device 5")
  })

  test("answers an empty list with a zero count for a User without notifications", async () => {
    const { service } = build()

    expect(await service.list(userId)).toEqual({ items: [], unreadCount: 0 })
  })
})

describe("NotificationService.markAllRead", () => {
  test("marks every notification of the User read", async () => {
    const { service } = build()
    await service.newSignIn(signedIn)
    await service.newSignIn(signedIn)

    await service.markAllRead(userId)

    const { items, unreadCount } = await service.list(userId)
    expect(unreadCount).toBe(0)
    expect(items.every((item) => item.read)).toBe(true)
  })
})

describe("NotificationService when the repository fails", () => {
  const failing = (inner: NotificationRepository): NotificationRepository => ({
    ...inner,
    create: async () => {
      throw new Error("connection refused for ada@example.com")
    },
  })

  test("newSignIn does not throw and logs notification_failed with the user id and the stage", async () => {
    const { service } = build(failing)

    await service.newSignIn(signedIn)

    const failed = lines(error).find((line) => line["message"] === "notification_failed")
    expect(failed).toMatchObject({ user_id: userId, stage: "create" })
    expect(JSON.stringify(failed)).not.toContain("Chrome on macOS")
  })

  test("devicesLoggedOut does not throw and creates nothing", async () => {
    const { service } = build(failing)

    await service.devicesLoggedOut({
      userId,
      email,
      actorSessionId: "s0",
      actorDeviceLabel: null,
      devices: [{ sessionId: "s1", deviceLabel: null }],
      at: start,
    })

    expect(lines(error).some((line) => line["message"] === "notification_failed")).toBe(true)
  })
})

describe("NotificationService email channel", () => {
  const loggedOut = {
    userId,
    email,
    actorSessionId: "s0",
    actorDeviceLabel: "Safari on iPhone",
    devices: [{ sessionId: "s1", deviceLabel: "Chrome on macOS" }],
    at: start,
  }

  test("a new sign-in sends the new-sign-in email in the background with the Device, the UTC time and the link (AC18)", async () => {
    const { service, sent, settleBackground, backgroundTasks } = build()

    await service.newSignIn(signedIn)

    expect(backgroundTasks).toHaveLength(1)
    await settleBackground()
    expect(sent).toEqual([
      {
        to: email,
        template: "new-sign-in",
        variables: {
          deviceLabel: "Chrome on macOS",
          signedInAt: "2026-01-01 10:00 UTC",
          link: `${appBaseUrl}/notifications`,
        },
      },
    ])
  })

  test("an unlabelled Device is named Unknown device", async () => {
    const { service, sent, settleBackground } = build()

    await service.newSignIn({ ...signedIn, deviceLabel: null })
    await settleBackground()

    expect(sent[0]?.variables).toMatchObject({ deviceLabel: "Unknown device" })
  })

  test("a remote log out sends one device-logged-out email per Device (AC18)", async () => {
    const { service, sent, settleBackground } = build()

    await service.devicesLoggedOut({
      ...loggedOut,
      devices: [
        { sessionId: "s1", deviceLabel: "Chrome on macOS" },
        { sessionId: "s2", deviceLabel: "Firefox on Linux" },
      ],
    })
    await settleBackground()

    expect(sent.map((message) => message.template)).toEqual(["device-logged-out", "device-logged-out"])
    expect(sent[0]).toEqual({
      to: email,
      template: "device-logged-out",
      variables: {
        deviceLabel: "Chrome on macOS",
        actorDeviceLabel: "Safari on iPhone",
        loggedOutAt: "2026-01-01 10:00 UTC",
        link: `${appBaseUrl}/notifications`,
      },
    })
  })

  test("email off for new sign-ins sends no new-sign-in email but still records the notification (AC21, D7)", async () => {
    const { service, sent, settleBackground, optOut } = build()
    await optOut({ type: "new_sign_in", channel: "email" })

    await service.newSignIn(signedIn)
    await settleBackground()

    expect(sent).toEqual([])
    expect((await service.list(userId)).unreadCount).toBe(1)
  })

  test("email off for one type leaves the other type's email on", async () => {
    const { service, sent, settleBackground, optOut } = build()
    await optOut({ type: "new_sign_in", channel: "email" })

    await service.devicesLoggedOut(loggedOut)
    await settleBackground()

    expect(sent.map((message) => message.template)).toEqual(["device-logged-out"])
  })

  test("push off alone does not stop the email", async () => {
    const { service, sent, settleBackground, optOut } = build()
    await optOut({ type: "new_sign_in", channel: "push" })

    await service.newSignIn(signedIn)
    await settleBackground()

    expect(sent).toHaveLength(1)
  })

  test("settings are read at send time, so a later opt-out applies to the next notification", async () => {
    const { service, sent, settleBackground, optOut } = build()
    await service.newSignIn(signedIn)
    await optOut({ type: "new_sign_in", channel: "email" })

    await service.newSignIn(signedIn)
    await settleBackground()

    expect(sent).toHaveLength(1)
  })

  test("a rejecting mailer keeps the notification, never throws and logs notification_failed without the email or the Device (AC22)", async () => {
    const { service } = build(undefined, {
      wrapMailer: () => ({ send: async () => ({ ok: false, reason: "rejected" }) }),
    })

    await service.newSignIn(signedIn)
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect((await service.list(userId)).items).toHaveLength(1)
    const failed = lines(error).find((line) => line["message"] === "notification_failed")
    expect(failed).toMatchObject({ user_id: userId, stage: "email" })
    const serialised = JSON.stringify(lines(error))
    expect(serialised).not.toContain(email)
    expect(serialised).not.toContain("Chrome on macOS")
  })

  test("a throwing mailer keeps the notification and never fails the background task", async () => {
    const { service, settleBackground } = build(undefined, {
      wrapMailer: () => ({
        send: async () => {
          throw new Error("socket closed")
        },
      }),
    })

    await service.newSignIn(signedIn)
    await settleBackground()

    expect((await service.list(userId)).items).toHaveLength(1)
    expect(lines(error).find((line) => line["message"] === "notification_failed")).toMatchObject({ stage: "email" })
  })

  test("an unreadable settings table keeps the notification, sends no email and logs notification_failed", async () => {
    const { service, sent, settleBackground } = build(undefined, {
      wrapSettings: (inner) => ({
        ...inner,
        listOptOuts: async () => {
          throw new Error("connection refused")
        },
      }),
    })

    await service.newSignIn(signedIn)
    await settleBackground()

    expect((await service.list(userId)).items).toHaveLength(1)
    expect(sent).toEqual([])
    expect(lines(error).find((line) => line["message"] === "notification_failed")).toMatchObject({
      user_id: userId,
      stage: "settings",
    })
  })

  test("no email is sent when the notification could not be recorded", async () => {
    const { service, sent, settleBackground } = build((inner) => ({
      ...inner,
      create: async () => {
        throw new Error("down")
      },
    }))

    await service.newSignIn(signedIn)
    await settleBackground()

    expect(sent).toEqual([])
  })
})
