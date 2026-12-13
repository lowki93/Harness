import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import { UserSessionsResponse } from "../../../src/identity/routes/session-routes"
import { NotificationListResponse } from "../../../src/notifications/routes/notification-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, postJson, signUpVerified } from "../../identity/services/support"

const chromeOnMac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
const iPhoneApp = "Harness-iOS/1.0 (iPhone)"
const email = "ada@example.com"
const password = "correct horse"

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

const setup = (wrap: (repositories: ReturnType<typeof createInMemoryRepositories>) => ReturnType<typeof createInMemoryRepositories> = (r) => r) => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = wrap(createInMemoryRepositories())
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return {
    app,
    recording,
    repositories,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

const logIn = async (context: ReturnType<typeof setup>, to = email, userAgent?: string) => {
  const response = await context.app.request("/v1/auth/log-in", {
    method: "POST",
    headers: { "content-type": "application/json", ...(userAgent === undefined ? {} : { "user-agent": userAgent }) },
    body: JSON.stringify({ email: to, password }),
  })
  expect(response.status).toBe(200)
  return SessionResponse.parse(await response.json()).token
}

const list = async (context: ReturnType<typeof setup>, token: string) => {
  const response = await context.app.request("/v1/users/me/notifications", { headers: bearer(token) })
  expect(response.status).toBe(200)
  return NotificationListResponse.parse(await response.json())
}

const markRead = (context: ReturnType<typeof setup>, token: string) =>
  context.app.request("/v1/users/me/notifications/read", { method: "POST", headers: bearer(token) })

describe("GET /v1/users/me/notifications", () => {
  test("answers 401 without a session", async () => {
    const { app } = setup()

    const response = await app.request("/v1/users/me/notifications")

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })

  test("is empty after sign-up verification, which notifies nothing", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    expect(await list(context, token)).toEqual({ items: [], unreadCount: 0 })
  })

  test("shows a new sign-in with the new Device label and time, unread", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    context.advance(60 * 1000)
    await logIn(context, email, chromeOnMac)

    const { items, unreadCount } = await list(context, token)

    expect(unreadCount).toBe(1)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      type: "new_sign_in",
      deviceLabel: "Chrome on macOS",
      actorDeviceLabel: null,
      createdAt: "2026-01-01T00:01:00.000Z",
      read: false,
    })
  })

  test("lists the newest first", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    context.advance(60 * 1000)
    await logIn(context, email, chromeOnMac)
    context.advance(60 * 1000)
    await logIn(context, email, iPhoneApp)

    const { items } = await list(context, token)

    expect(items.map((item) => item.createdAt)).toEqual(["2026-01-01T00:02:00.000Z", "2026-01-01T00:01:00.000Z"])
  })

  test("answers at most 50 items while unreadCount counts every unread notification", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const user = await context.repositories.userRepository.findByEmail(email)
    for (let index = 0; index < 55; index += 1) {
      await context.repositories.notificationRepository.create({
        userId: user?.id ?? "",
        type: "new_sign_in",
        deviceLabel: `Device ${index}`,
        actorDeviceLabel: null,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
      })
    }

    const { items, unreadCount } = await list(context, token)

    expect(items).toHaveLength(50)
    expect(unreadCount).toBe(55)
    expect(items[0]?.deviceLabel).toBe("Device 54")
  })

  test("shows a device_logged_out notification naming the logged-out Device and the acting Device", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    const second = await logIn(context, email, chromeOnMac)
    const third = await logIn(context, email, iPhoneApp)
    const sessions = UserSessionsResponse.parse(
      await (await context.app.request("/v1/users/me/sessions", { headers: bearer(second) })).json(),
    ).sessions
    const target = sessions.find((session) => session.label === "Harness app on iPhone")
    context.advance(60 * 1000)

    const response = await context.app.request(`/v1/users/me/sessions/${target?.id}/log-out`, {
      method: "POST",
      headers: bearer(second),
    })

    expect(response.status).toBe(204)
    const { items } = await list(context, first.token)
    expect(items[0]).toMatchObject({
      type: "device_logged_out",
      deviceLabel: "Harness app on iPhone",
      actorDeviceLabel: "Chrome on macOS",
      createdAt: "2026-01-01T00:01:00.000Z",
      read: false,
    })
    expect((await context.app.request("/v1/users/me", { headers: bearer(third) })).status).toBe(401)
  })

  test("logging out all other Devices creates one notification per Device", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    await logIn(context, email, chromeOnMac)
    await logIn(context, email, iPhoneApp)
    await markRead(context, first.token)

    const response = await context.app.request("/v1/users/me/sessions/log-out-others", { method: "POST", headers: bearer(first.token) })

    expect(response.status).toBe(204)
    const { items, unreadCount } = await list(context, first.token)
    const loggedOut = items.filter((item) => item.type === "device_logged_out")
    expect(unreadCount).toBe(2)
    expect(loggedOut).toHaveLength(2)
    expect(loggedOut.map((item) => item.deviceLabel).sort()).toEqual(["Chrome on macOS", "Harness app on iPhone"])
    expect(loggedOut.every((item) => item.actorDeviceLabel === null)).toBe(true)
  })

  test("logging out one's own Device creates no notification", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const second = await logIn(context, email, iPhoneApp)
    await markRead(context, token)
    const before = await list(context, token)

    const response = await context.app.request("/v1/auth/log-out", { method: "POST", headers: bearer(second) })
    expect(response.status).toBe(204)

    expect(await list(context, token)).toEqual(before)
  })

  test("a User never sees or counts another User's notifications", async () => {
    const context = setup()
    const ada = await signUpVerified(context.app, context.recording)
    const grace = await signUpVerified(context.app, context.recording, "grace@example.com")
    await logIn(context, email, chromeOnMac)
    await logIn(context, "grace@example.com", iPhoneApp)
    await logIn(context, "grace@example.com", iPhoneApp)

    const adaList = await list(context, ada.token)
    const graceList = await list(context, grace.token)

    expect(adaList.items).toHaveLength(1)
    expect(adaList.unreadCount).toBe(1)
    expect(graceList.items).toHaveLength(2)
    expect(graceList.unreadCount).toBe(2)
  })
})

describe("POST /v1/users/me/notifications/read", () => {
  test("answers 401 without a session", async () => {
    const { app } = setup()

    const response = await app.request("/v1/users/me/notifications/read", { method: "POST" })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })

  test("answers 204 and the next list has unreadCount 0 with every item read", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await logIn(context, email, chromeOnMac)
    await logIn(context, email, iPhoneApp)

    const response = await markRead(context, token)

    expect(response.status).toBe(204)
    const { items, unreadCount } = await list(context, token)
    expect(unreadCount).toBe(0)
    expect(items).toHaveLength(2)
    expect(items.every((item) => item.read)).toBe(true)
  })

  test("a User never marks another User's notifications read", async () => {
    const context = setup()
    const ada = await signUpVerified(context.app, context.recording)
    const grace = await signUpVerified(context.app, context.recording, "grace@example.com")
    await logIn(context, email, chromeOnMac)
    await logIn(context, "grace@example.com", iPhoneApp)

    await markRead(context, ada.token)

    expect((await list(context, ada.token)).unreadCount).toBe(0)
    expect((await list(context, grace.token)).unreadCount).toBe(1)
  })
})

describe("a failing notification store", () => {
  test("log in still answers 200 and logs notification_failed", async () => {
    const context = setup((repositories) => ({
      ...repositories,
      notificationRepository: {
        ...repositories.notificationRepository,
        create: async () => {
          throw new Error("connection refused")
        },
      },
    }))
    await signUpVerified(context.app, context.recording)

    const response = await postJson(context.app, "/v1/auth/log-in", { email, password })

    expect(response.status).toBe(200)
    const failed = error.mock.calls.map((call) => String(call[0])).filter((line) => line.includes("notification_failed"))
    expect(failed).toHaveLength(1)
    expect(failed[0]).not.toContain(email)
  })
})
