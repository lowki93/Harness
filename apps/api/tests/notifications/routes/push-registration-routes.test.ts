import { randomUUID } from "node:crypto"

import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import { UserSessionsResponse } from "../../../src/identity/routes/session-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"
import { createRecordingPushSender } from "../../shared/fakes/recording-push-sender"

const email = "ada@example.com"
const password = "correct horse"
const path = "/v1/users/me/push-registration"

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
  const push = createRecordingPushSender()
  const backgroundTasks: Promise<unknown>[] = []
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    pushSender: push.sender,
    background: (task) => void backgroundTasks.push(task),
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return { app, recording, repositories, push, settleBackground: async () => void (await Promise.all(backgroundTasks)) }
}

type Context = ReturnType<typeof setup>

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

const register = (context: Context, token: string, body: unknown) =>
  context.app.request(path, {
    method: "PUT",
    headers: { ...bearer(token), "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const unregister = (context: Context, token: string) => context.app.request(path, { method: "DELETE", headers: bearer(token) })

const logIn = async (context: Context) => {
  const response = await context.app.request("/v1/auth/log-in", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 (Macintosh) Chrome/120" },
    body: JSON.stringify({ email, password }),
  })
  return SessionResponse.parse(await response.json()).token
}

const userIdOf = async (context: Context) => {
  const user = await context.repositories.userRepository.findByEmail(email)
  if (user === undefined) throw new Error("no user")
  return user.id
}

// Every token registered for the user, whichever session holds it.
const registeredTokens = async (context: Context) =>
  (await context.repositories.pushRegistrationRepository.listOthers(await userIdOf(context), randomUUID(), new Date(0)))
    .map((registration) => registration.token)
    .sort()

describe("PUT /v1/users/me/push-registration", () => {
  test("answers 401 without a session", async () => {
    const context = setup()

    const response = await context.app.request(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "fcm-token-1" }),
    })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })

  test("stores the token for the current session and answers 204 (AC23)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await register(context, token, { token: "fcm-token-1" })

    expect(response.status).toBe(204)
    expect(await registeredTokens(context)).toEqual(["fcm-token-1"])
  })

  test("registering again replaces the session's token and keeps one registration", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await register(context, token, { token: "fcm-token-1" })

    const response = await register(context, token, { token: "fcm-token-2" })

    expect(response.status).toBe(204)
    expect(await registeredTokens(context)).toEqual(["fcm-token-2"])
  })

  test("moves a token held by another session to the current one", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    const secondToken = await logIn(context)
    await register(context, first.token, { token: "shared-phone-token" })

    const response = await register(context, secondToken, { token: "shared-phone-token" })

    expect(response.status).toBe(204)
    expect(await registeredTokens(context)).toEqual(["shared-phone-token"])
    await unregister(context, first.token)
    expect(await registeredTokens(context)).toEqual(["shared-phone-token"])
  })

  test.each([
    ["an empty token", { token: "" }],
    ["a token over 4096 characters", { token: "x".repeat(4097) }],
    ["a missing token", {}],
    ["a non-string token", { token: 12 }],
  ])("answers 400 invalid_input for %s and stores nothing", async (_name, body) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await register(context, token, body)

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
    expect(await registeredTokens(context)).toEqual([])
  })

  test("accepts a token of exactly 4096 characters", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await register(context, token, { token: "x".repeat(4096) })

    expect(response.status).toBe(204)
  })

  test("never logs the token", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    await register(context, token, { token: "secret-fcm-token-value" })

    expect(JSON.stringify([...info.mock.calls, ...error.mock.calls])).not.toContain("secret-fcm-token-value")
  })
})

describe("DELETE /v1/users/me/push-registration", () => {
  test("answers 401 without a session", async () => {
    const context = setup()

    expect((await context.app.request(path, { method: "DELETE" })).status).toBe(401)
  })

  test("removes the current session's registration and is idempotent", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    const secondToken = await logIn(context)
    await register(context, first.token, { token: "first-token" })
    await register(context, secondToken, { token: "second-token" })

    expect((await unregister(context, first.token)).status).toBe(204)
    expect((await unregister(context, first.token)).status).toBe(204)

    expect(await registeredTokens(context)).toEqual(["second-token"])
  })
})

describe("a session that ends takes its registration with it (AC25)", () => {
  test("logging out", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    const secondToken = await logIn(context)
    await register(context, first.token, { token: "first-token" })
    await register(context, secondToken, { token: "second-token" })

    await context.app.request("/v1/auth/log-out", { method: "POST", headers: bearer(first.token) })

    expect(await registeredTokens(context)).toEqual(["second-token"])
  })

  test("logging out the other sessions", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    const secondToken = await logIn(context)
    await register(context, first.token, { token: "first-token" })
    await register(context, secondToken, { token: "second-token" })

    await context.app.request("/v1/users/me/sessions/log-out-others", { method: "POST", headers: bearer(first.token) })

    expect(await registeredTokens(context)).toEqual(["first-token"])
  })
})

describe("push delivery through the app", () => {
  test("a new sign-in is pushed to every other registered session (AC23)", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    await register(context, first.token, { token: "first-token" })
    const secondToken = await logIn(context)
    await register(context, secondToken, { token: "second-token" })
    context.push.sent.length = 0

    await logIn(context)
    await context.settleBackground()

    expect(context.push.sent.map((push) => push.token).sort()).toEqual(["first-token", "second-token"])
    expect(context.push.sent[0]?.data).toMatchObject({ type: "new_sign_in" })
  })

  test("revoking a Device pushes the remaining sessions but never the acting one nor the revoked one", async () => {
    const context = setup()
    const actor = await signUpVerified(context.app, context.recording)
    const revokedToken = await logIn(context)
    const bystanderToken = await logIn(context)
    await register(context, actor.token, { token: "actor-token" })
    await register(context, revokedToken, { token: "revoked-token" })
    await register(context, bystanderToken, { token: "bystander-token" })
    context.push.sent.length = 0
    const listed = await context.app.request("/v1/users/me/sessions", { headers: bearer(revokedToken) })
    const revoked = UserSessionsResponse.parse(await listed.json()).sessions.find((session) => session.current)

    const response = await context.app.request(`/v1/users/me/sessions/${revoked?.id}/log-out`, { method: "POST", headers: bearer(actor.token) })
    await context.settleBackground()

    expect(response.status).toBe(204)
    expect(context.push.sent.map((push) => push.token)).toEqual(["bystander-token"])
    expect(context.push.sent[0]?.data).toMatchObject({ type: "device_logged_out" })
  })

  test("with push off for the type nothing is sent (AC24)", async () => {
    const context = setup()
    const first = await signUpVerified(context.app, context.recording)
    await register(context, first.token, { token: "first-token" })
    await context.app.request("/v1/users/me/notification-settings", {
      method: "PUT",
      headers: { ...bearer(first.token), "content-type": "application/json" },
      body: JSON.stringify({ newSignIn: { email: true, push: false }, deviceLoggedOut: { email: true, push: true } }),
    })
    context.push.sent.length = 0

    await logIn(context)
    await context.settleBackground()

    expect(context.push.sent).toEqual([])
  })
})
