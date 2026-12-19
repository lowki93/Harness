import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import type { OptOut } from "../../../src/notifications/domain/notification-settings"
import type { NotificationRepository } from "../../../src/notifications/repositories/notification-repository"
import type { NotificationSettingsRepository } from "../../../src/notifications/repositories/notification-settings-repository"
import type { PushRegistrationRepository } from "../../../src/notifications/repositories/push-registration-repository"
import type { Mailer } from "../../../src/shared/mailer"
import { disabledPushSender, type PushSender } from "../../../src/shared/push-sender"
import { createNotificationService } from "../../../src/notifications/services/notification-service"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer } from "../../shared/fakes/recording-mailer"
import { createRecordingProfileEvents } from "../../shared/fakes/recording-profile-events"
import { createRecordingPushSender } from "../../shared/fakes/recording-push-sender"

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
    readonly wrapRegistrations?: (inner: PushRegistrationRepository) => PushRegistrationRepository
    readonly pushSender?: PushSender
  } = {},
) => {
  const repositories = createInMemoryRepositories()
  const recording = createRecordingMailer()
  const profileEvents = createRecordingProfileEvents()
  // Background tasks the service started, so a test waits for them like the Worker's waitUntil does.
  const backgroundTasks: Promise<unknown>[] = []
  let current = start
  const service = createNotificationService({
    notifications: wrap(repositories.notificationRepository),
    settings: (options.wrapSettings ?? ((inner) => inner))(repositories.notificationSettingsRepository),
    pushRegistrations: (options.wrapRegistrations ?? ((inner) => inner))(repositories.pushRegistrationRepository),
    pushSender: options.pushSender ?? disabledPushSender,
    mailer: (options.wrapMailer ?? ((inner) => inner))(recording.mailer),
    profileEvents: profileEvents.events,
    appBaseUrl,
    background: (task) => void backgroundTasks.push(task),
    now: () => current,
    sessionLifetimeMs: 30 * 24 * 60 * 60 * 1000,
  })
  return {
    service,
    repositories,
    profileEvents,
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

describe("NotificationService notifications signal", () => {
  const loggedOutBy = (devices: readonly { sessionId: string; deviceLabel: string | null }[]) => ({
    userId,
    email,
    actorSessionId: "s0",
    actorDeviceLabel: "Safari on iPhone",
    devices,
    at: start,
  })

  test("newSignIn signals the user once after the row is written, in the background", async () => {
    const { service, profileEvents, backgroundTasks, settleBackground } = build()
    const before = backgroundTasks.length

    await service.newSignIn(signedIn)

    expect(backgroundTasks.length).toBeGreaterThan(before)
    await settleBackground()
    expect(profileEvents.notifications).toEqual([userId])
  })

  test("devicesLoggedOut signals once per call after the loop", async () => {
    const { service, profileEvents, settleBackground } = build()

    await service.devicesLoggedOut(
      loggedOutBy([
        { sessionId: "s1", deviceLabel: "Chrome on macOS" },
        { sessionId: "s2", deviceLabel: null },
      ]),
    )

    await settleBackground()
    expect(profileEvents.notifications).toEqual([userId])
  })

  test("devicesLoggedOut with no device signals nothing", async () => {
    const { service, profileEvents, settleBackground } = build()

    await service.devicesLoggedOut(loggedOutBy([]))

    await settleBackground()
    expect(profileEvents.notifications).toEqual([])
  })

  test("signals nothing when no row was created", async () => {
    const failing = (inner: NotificationRepository): NotificationRepository => ({
      ...inner,
      create: async () => {
        throw new Error("down")
      },
    })
    const { service, profileEvents, settleBackground } = build(failing)

    await service.newSignIn(signedIn)
    await service.devicesLoggedOut(loggedOutBy([{ sessionId: "s1", deviceLabel: null }]))

    await settleBackground()
    expect(profileEvents.notifications).toEqual([])
  })

  test("markAllRead signals the user once", async () => {
    const { service, profileEvents, settleBackground } = build()

    await service.markAllRead(userId)

    await settleBackground()
    expect(profileEvents.notifications).toEqual([userId])
  })

  test("a failing ProfileEvents is logged as notifications_event_publish_failed and the action succeeds", async () => {
    const { service, profileEvents, settleBackground } = build()
    profileEvents.failWith(new Error("hub down"))

    await service.newSignIn(signedIn)
    await service.markAllRead(userId)
    await settleBackground()

    expect((await service.list(userId)).unreadCount).toBe(0)
    const failures = lines(error).filter((line) => line["message"] === "notifications_event_publish_failed")
    expect(failures).toHaveLength(2)
    expect(failures[0]).toMatchObject({ user_id: userId })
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

    // The signal and the email.
    expect(backgroundTasks).toHaveLength(2)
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

describe("NotificationService push channel", () => {
  const phone = "fcm-token-phone"
  const laptop = "fcm-token-laptop"
  const secret = "fcm-token-secret-value"

  // A real user with real sessions, so the registrations obey the session cascade like the database.
  const withDevices = async (options: Parameters<typeof build>[1] = {}) => {
    const recording = createRecordingPushSender()
    const context = build(undefined, { pushSender: recording.sender, ...options })
    const { userRepository, sessionRepository, pushRegistrationRepository } = context.repositories
    const user = await userRepository.create({ email, passwordHash: "hash", now: start })
    if (user === "email_taken") throw new Error("unexpected email_taken")
    const open = async (deviceLabel: string, token?: string) => {
      const sessionId = await sessionRepository.create({
        userId: user.id,
        tokenHash: `${deviceLabel}-hash`,
        now: start,
        expectedPasswordHash: "hash",
        deviceLabel,
      })
      if (sessionId === undefined) throw new Error("session not created")
      if (token !== undefined) await pushRegistrationRepository.upsert({ sessionId, userId: user.id, token, now: start })
      return sessionId
    }
    return { ...context, push: recording, userId: user.id, open }
  }

  test("a new sign-in is pushed in the background to every other session with a registration, never to the new one (AC23)", async () => {
    const { service, push, settleBackground, userId: id, open } = await withDevices()
    await open("Safari on iPhone", phone)
    await open("Firefox on Linux", laptop)
    const newSession = await open("Chrome on macOS", "fcm-token-new")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(push.sent.map((message) => message.token).sort()).toEqual([laptop, phone])
  })

  test("the data names the notification, its type and the Devices and holds no text", async () => {
    const { service, push, settleBackground, userId: id, open } = await withDevices()
    await open("Safari on iPhone", phone)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    const created = (await service.list(id)).items[0]
    expect(push.sent).toEqual([
      { token: phone, data: { notificationId: created?.id ?? "", type: "new_sign_in", deviceLabel: "Chrome on macOS", actorDeviceLabel: null } },
    ])
  })

  test("a remote log out is pushed once per logged-out Device to the other sessions, never to the acting one (AC23)", async () => {
    const { service, push, settleBackground, userId: id, open } = await withDevices()
    const actor = await open("Safari on iPhone", phone)
    await open("Firefox on Linux", laptop)

    await service.devicesLoggedOut({
      userId: id,
      email,
      actorSessionId: actor,
      actorDeviceLabel: "Safari on iPhone",
      devices: [
        { sessionId: "gone-1", deviceLabel: "Chrome on macOS" },
        { sessionId: "gone-2", deviceLabel: "Edge on Windows" },
      ],
      at: start,
    })
    await settleBackground()

    expect(push.sent.map((message) => [message.token, message.data.deviceLabel, message.data.actorDeviceLabel])).toEqual([
      [laptop, "Chrome on macOS", "Safari on iPhone"],
      [laptop, "Edge on Windows", "Safari on iPhone"],
    ])
  })

  test("push off for the type sends nothing but still records the notification and sends the email (AC24)", async () => {
    const { service, push, sent, settleBackground, userId: id, open, repositories } = await withDevices()
    await open("Safari on iPhone", phone)
    const newSession = await open("Chrome on macOS")
    await repositories.notificationSettingsRepository.replaceOptOuts(id, [{ type: "new_sign_in", channel: "push" }])

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(push.sent).toEqual([])
    expect((await service.list(id)).unreadCount).toBe(1)
    expect(sent).toHaveLength(1)
  })

  test("push off for one type leaves the other type's push on", async () => {
    const { service, push, settleBackground, userId: id, open, repositories } = await withDevices()
    const actor = await open("Safari on iPhone")
    await open("Firefox on Linux", laptop)
    await repositories.notificationSettingsRepository.replaceOptOuts(id, [{ type: "new_sign_in", channel: "push" }])

    await service.devicesLoggedOut({
      userId: id,
      email,
      actorSessionId: actor,
      actorDeviceLabel: null,
      devices: [{ sessionId: "gone", deviceLabel: null }],
      at: start,
    })
    await settleBackground()

    expect(push.sent.map((message) => message.token)).toEqual([laptop])
  })

  test("email off alone does not stop the push", async () => {
    const { service, push, sent, settleBackground, userId: id, open, repositories } = await withDevices()
    await open("Safari on iPhone", phone)
    const newSession = await open("Chrome on macOS")
    await repositories.notificationSettingsRepository.replaceOptOuts(id, [{ type: "new_sign_in", channel: "email" }])

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(sent).toEqual([])
    expect(push.sent).toHaveLength(1)
  })

  test("without a configured provider no registration is read and no push is sent (AC29)", async () => {
    let reads = 0
    const context = build(undefined, {
      wrapRegistrations: (inner) => ({
        ...inner,
        listOthers: async (...input) => {
          reads += 1
          return inner.listOthers(...input)
        },
      }),
    })

    await context.service.newSignIn(signedIn)
    await context.settleBackground()

    expect(reads).toBe(0)
    expect(context.sent).toHaveLength(1)
    expect(lines(error)).toEqual([])
  })

  test("a session with no other registration starts no push task and logs no push line", async () => {
    const { service, push, backgroundTasks, userId: id, open } = await withDevices()
    const newSession = await open("Chrome on macOS", "fcm-token-new")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })

    expect(push.sent).toEqual([])
    // Only the signal and the email task.
    expect(backgroundTasks).toHaveLength(2)
    expect(lines(info).some((line) => String(line["message"]).startsWith("push_"))).toBe(false)
  })

  test("logs push_sent with the count and the type, and never the token or the Device (D41)", async () => {
    const { service, settleBackground, userId: id, open } = await withDevices()
    await open("Safari on iPhone", secret)
    await open("Firefox on Linux", laptop)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(lines(info).find((line) => line["message"] === "push_sent")).toMatchObject({ user_id: id, type: "new_sign_in", count: "2" })
    const serialised = JSON.stringify([...lines(info), ...lines(error)])
    expect(serialised).not.toContain(secret)
    expect(serialised).not.toContain("Safari on iPhone")
    expect(serialised).not.toContain(email)
  })

  test("an UNREGISTERED answer deletes that registration only and logs push_registration_removed without the token (AC22)", async () => {
    const answers = { [secret]: { ok: false, reason: "unregistered" } as const }
    const recording = createRecordingPushSender(answers)
    const { service, settleBackground, userId: id, open, repositories } = await withDevices({ pushSender: recording.sender })
    await open("Safari on iPhone", secret)
    await open("Firefox on Linux", laptop)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(recording.sent.map((message) => message.token).sort()).toEqual([laptop, secret].sort())
    expect((await repositories.pushRegistrationRepository.listOthers(id, newSession, new Date(0))).map((entry) => entry.token)).toEqual([laptop])
    expect(lines(info).find((line) => line["message"] === "push_registration_removed")).toMatchObject({ user_id: id, reason: "unregistered" })
    expect(JSON.stringify([...lines(info), ...lines(error)])).not.toContain(secret)
  })

  test.each(["rejected", "unreachable", "timeout"] as const)(
    "a %s answer keeps the registration, logs push_failed with the reason and never fails the action (AC22)",
    async (reason) => {
      const recording = createRecordingPushSender({ [secret]: { ok: false, reason } })
      const { service, settleBackground, userId: id, open, repositories } = await withDevices({ pushSender: recording.sender })
      await open("Safari on iPhone", secret)
      const newSession = await open("Chrome on macOS")

      await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
      await settleBackground()

      expect((await service.list(id)).items).toHaveLength(1)
      expect(await repositories.pushRegistrationRepository.listOthers(id, newSession, new Date(0))).toHaveLength(1)
      expect(lines(error).find((line) => line["message"] === "push_failed")).toMatchObject({ user_id: id, type: "new_sign_in", reason, count: "1" })
      expect(JSON.stringify([...lines(info), ...lines(error)])).not.toContain(secret)
    },
  )

  test("push_failed carries the HTTP status FCM answered, never the token", async () => {
    const recording = createRecordingPushSender({ [secret]: { ok: false, reason: "rejected", status: "403" } })
    const { service, settleBackground, userId: id, open } = await withDevices({ pushSender: recording.sender })
    await open("Safari on iPhone", secret)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(lines(error).find((line) => line["message"] === "push_failed")).toMatchObject({ reason: "rejected", status: "403", count: "1" })
    expect(JSON.stringify(lines(error))).not.toContain(secret)
  })

  test("a Device whose session expired (idle for more than 30 days) receives no push (AC23)", async () => {
    const { service, push, settleBackground, userId: id, open, repositories, advance } = await withDevices()
    await open("Safari on iPhone", phone)
    await open("Firefox on Linux", laptop)
    advance(31 * 24 * 60 * 60 * 1000)
    const newSession = await repositories.sessionRepository.create({
      userId: id,
      tokenHash: "new-hash",
      now: new Date(start.getTime() + 31 * 24 * 60 * 60 * 1000),
      expectedPasswordHash: "hash",
      deviceLabel: "Chrome on macOS",
    })
    if (newSession === undefined) throw new Error("session not created")
    // The laptop was used again the day before; the phone was not.
    const laptopSession = (await repositories.pushRegistrationRepository.listOthers(id, newSession, new Date(0))).find((entry) => entry.token === laptop)
    await repositories.sessionRepository.touch(laptopSession?.sessionId ?? "", new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000))

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession, at: new Date(start.getTime() + 31 * 24 * 60 * 60 * 1000) })
    await settleBackground()

    expect(push.sent.map((message) => message.token)).toEqual([laptop])
  })

  test("a throwing sender is logged as push_failed, the next token is still tried and nothing throws", async () => {
    const sent: string[] = []
    const sender: PushSender = {
      enabled: true,
      send: async ({ token }) => {
        sent.push(token)
        if (token === secret) throw new Error(`socket closed for ${token}`)
        return { ok: true }
      },
    }
    const { service, settleBackground, userId: id, open } = await withDevices({ pushSender: sender })
    await open("Safari on iPhone", secret)
    await open("Firefox on Linux", laptop)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(sent.sort()).toEqual([laptop, secret].sort())
    expect(lines(error).find((line) => line["message"] === "push_failed")).toMatchObject({ user_id: id, reason: "unreachable" })
    expect(JSON.stringify(lines(error))).not.toContain(secret)
  })

  test("a registration that cannot be removed is logged by stage and never fails the task", async () => {
    const recording = createRecordingPushSender({ [secret]: { ok: false, reason: "unregistered" } })
    const { service, settleBackground, userId: id, open } = await withDevices({
      pushSender: recording.sender,
      wrapRegistrations: (inner) => ({
        ...inner,
        removeByToken: async () => {
          throw new Error(`connection refused ${secret}`)
        },
      }),
    })
    await open("Safari on iPhone", secret)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(lines(error).find((line) => line["message"] === "notification_failed")).toMatchObject({ user_id: id, stage: "push_removal" })
  })

  test("unreadable registrations keep the notification and the email and log notification_failed", async () => {
    const { service, sent, settleBackground, userId: id, open } = await withDevices({
      wrapRegistrations: (inner) => ({
        ...inner,
        listOthers: async () => {
          throw new Error("connection refused")
        },
      }),
    })
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect((await service.list(id)).items).toHaveLength(1)
    expect(sent).toHaveLength(1)
    expect(lines(error).find((line) => line["message"] === "notification_failed")).toMatchObject({ user_id: id, stage: "push" })
  })

  test("an unreadable settings table sends no push either", async () => {
    const { service, push, settleBackground, userId: id, open } = await withDevices({
      wrapSettings: (inner) => ({
        ...inner,
        listOptOuts: async () => {
          throw new Error("connection refused")
        },
      }),
    })
    await open("Safari on iPhone", phone)
    const newSession = await open("Chrome on macOS")

    await service.newSignIn({ ...signedIn, userId: id, sessionId: newSession })
    await settleBackground()

    expect(push.sent).toEqual([])
  })

  test("no push is sent when the notification could not be recorded", async () => {
    const recording = createRecordingPushSender()
    const context = build(
      (inner) => ({
        ...inner,
        create: async () => {
          throw new Error("down")
        },
      }),
      { pushSender: recording.sender },
    )
    const user = await context.repositories.userRepository.create({ email, passwordHash: "hash", now: start })
    if (user === "email_taken") throw new Error("unexpected email_taken")
    const sessionId = await context.repositories.sessionRepository.create({ userId: user.id, tokenHash: "h", now: start, expectedPasswordHash: "hash", deviceLabel: null })
    await context.repositories.pushRegistrationRepository.upsert({ sessionId: sessionId ?? "", userId: user.id, token: phone, now: start })

    await context.service.newSignIn({ ...signedIn, userId: user.id, sessionId: "other" })
    await context.settleBackground()

    expect(recording.sent).toEqual([])
  })
})
