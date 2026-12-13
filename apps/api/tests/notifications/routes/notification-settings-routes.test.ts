import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import { NotificationListResponse } from "../../../src/notifications/routes/notification-routes"
import { NotificationSettingsResponse } from "../../../src/notifications/routes/notification-settings-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"

const email = "ada@example.com"
const password = "correct horse"
const path = "/v1/users/me/notification-settings"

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

const setup = () => {
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return { app, recording, repositories }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

const put = (context: ReturnType<typeof setup>, token: string, body: unknown) =>
  context.app.request(path, {
    method: "PUT",
    headers: { ...bearer(token), "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const get = async (context: ReturnType<typeof setup>, token: string) => {
  const response = await context.app.request(path, { headers: bearer(token) })
  expect(response.status).toBe(200)
  return NotificationSettingsResponse.parse(await response.json())
}

const logIn = async (context: ReturnType<typeof setup>) => {
  const response = await context.app.request("/v1/auth/log-in", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
  return SessionResponse.parse(await response.json()).token
}

const post = (context: ReturnType<typeof setup>, token: string, route: string, body: unknown) =>
  context.app.request(`/v1/users/me/${route}`, {
    method: "POST",
    headers: { ...bearer(token), "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const allOff = { newSignIn: { email: false, push: false }, deviceLoggedOut: { email: false, push: false } }
const allOn = { newSignIn: { email: true, push: true }, deviceLoggedOut: { email: true, push: true } }

describe("GET /v1/users/me/notification-settings", () => {
  test("answers 401 without a session", async () => {
    const { app } = setup()

    const response = await app.request(path)

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })

  test("answers every switch true for a user with no opt-out row (AC15)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    expect(await get(context, token)).toEqual(allOn)
  })
})

describe("PUT /v1/users/me/notification-settings", () => {
  test("answers 401 without a session", async () => {
    const { app } = setup()

    const response = await app.request(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(allOn),
    })

    expect(response.status).toBe(401)
  })

  test("answers 200 with the saved matrix and any later GET, from any session of the user, returns it (AC16)", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    const second = await logIn(context)
    const matrix = { newSignIn: { email: false, push: true }, deviceLoggedOut: { email: true, push: false } }

    const response = await put(context, first.token, matrix)

    expect(response.status).toBe(200)
    expect(NotificationSettingsResponse.parse(await response.json())).toEqual(matrix)
    expect(await get(context, second)).toEqual(matrix)
  })

  test.each([
    ["an empty body", {}],
    ["a missing type", { newSignIn: { email: true, push: true } }],
    ["a missing channel", { newSignIn: { email: true }, deviceLoggedOut: { email: true, push: true } }],
    ["a non-boolean switch", { newSignIn: { email: "no", push: true }, deviceLoggedOut: { email: true, push: true } }],
  ])("answers 400 invalid_input for %s and saves nothing", async (_name, body) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await put(context, token, body)

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
    expect(await get(context, token)).toEqual(allOn)
  })

  test("answers 400 invalid_input for a body that is not JSON", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await context.app.request(path, {
      method: "PUT",
      headers: { ...bearer(token), "content-type": "application/json" },
      body: "not json",
    })

    expect(response.status).toBe(400)
  })

  test("one user's matrix never shows to another user", async () => {
    const context = setup()
    const ada = await signUpVerified(context.app, context.recording)
    const grace = await signUpVerified(context.app, context.recording, "grace@example.com")
    await put(context, ada.token, { newSignIn: { email: false, push: false }, deviceLoggedOut: { email: false, push: false } })

    expect(await get(context, grace.token)).toEqual(allOn)
  })
})

describe("security emails with every notification switch off", () => {
  test("password changed, email changed and account deleted notices are still sent (AC19, D3)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await put(context, token, allOff)

    expect((await post(context, token, "password", { currentPassword: password, newPassword: "a new password" })).status).toBe(204)
    expect(context.recording.sentTo(email).map((message) => message.template)).toContain("password-changed")

    const newEmail = "ada.lovelace@example.com"
    expect((await post(context, token, "email", { newEmail, currentPassword: "a new password" })).status).toBe(204)
    const code = context.recording.sentTo(newEmail).at(-1)
    const confirmed = await post(context, token, "email/verify", {
      code: code !== undefined && "code" in code.variables ? code.variables.code : "",
    })
    expect(confirmed.status).toBe(200)
    expect(context.recording.sentTo(email).map((message) => message.template)).toContain("email-changed")

    expect((await post(context, token, "delete", { currentPassword: "a new password" })).status).toBe(204)
    expect(context.recording.sentTo(newEmail).map((message) => message.template)).toContain("account-deleted")
  })
})

describe("notification emails through the app", () => {
  test("a log in sends the new-sign-in email, and none once the email switch is off (AC18, AC21)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    await logIn(context)
    expect(context.recording.notificationEmails.map((message) => message.template)).toEqual(["new-sign-in"])

    await put(context, token, { ...allOn, newSignIn: { email: false, push: true } })
    await logIn(context)
    expect(context.recording.notificationEmails).toHaveLength(1)
  })

  test("a mailer that fails leaves the log in successful and the notification listed (AC22)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const failing = createApp({
      checkDatabase: async () => {},
      ...context.repositories,
      mailer: { send: async () => ({ ok: false, reason: "rejected" }) },
      now: () => new Date("2026-01-01T00:00:00Z"),
      appBaseUrl: "https://harness.example.com",
      cookieSecure: true,
      clientAddress: () => "unknown",
    })

    const response = await failing.request("/v1/auth/log-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    })

    expect(response.status).toBe(200)
    const listed = await failing.request("/v1/users/me/notifications", { headers: bearer(token) })
    expect(NotificationListResponse.parse(await listed.json()).items).toHaveLength(1)
  })
})
