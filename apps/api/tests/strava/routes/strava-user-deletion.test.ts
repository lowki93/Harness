import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import type { StravaConfig } from "../../../src/shared/config"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"
import { createFakeStravaClient, okExchange } from "../fakes/fake-strava-client"

const tokenKey = Buffer.alloc(32, 7).toString("base64")
const configured: StravaConfig = { mode: "strava", clientId: "12345", clientSecret: "client-secret", tokenKey }
const both = "activity:read_all,activity:write"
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

const setup = (answers: Parameters<typeof createFakeStravaClient>[0] = {}) => {
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const strava = createFakeStravaClient(answers)
  const background: Promise<unknown>[] = []
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    stravaConfig: configured,
    stravaClient: strava.client,
    background: (task) => void background.push(task),
  })
  return { app, recording, repositories, strava, settle: () => Promise.all(background) }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })
const connect = (context: ReturnType<typeof setup>, token: string, code = "c") =>
  context.app.request("/v1/strava/connection", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify({ code, scope: both }),
  })
const deleteAccount = (context: ReturnType<typeof setup>, token: string, currentPassword = password) =>
  context.app.request("/v1/users/me/delete", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify({ currentPassword }),
  })
const userIdOf = async (context: ReturnType<typeof setup>, email: string) => {
  const user = await context.repositories.userRepository.findByEmail(email)
  if (user === undefined) throw new Error(`no user ${email}`)
  return user.id
}
const connectionOf = (context: ReturnType<typeof setup>, userId: string) => context.repositories.stravaConnectionRepository.findByUserId(userId)

describe("POST /v1/users/me/delete with a Strava connection (AC19)", () => {
  test("removes the connection and revokes the refresh token on Strava in the background", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token)
    const userId = await userIdOf(context, "ada@example.com")
    expect(await connectionOf(context, userId)).toBeDefined()

    const response = await deleteAccount(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(await connectionOf(context, userId)).toBeUndefined()
    expect(context.strava.revoked).toEqual(["refresh-from-exchange"])
  })

  test("a revoke Strava refuses is logged by user and result, and the deletion still succeeds", async () => {
    const context = setup({ revoke: () => ({ kind: "unavailable", reason: "server_error", status: "500" }) })
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token)
    const userId = await userIdOf(context, "ada@example.com")

    const response = await deleteAccount(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(await context.repositories.userRepository.findByEmail("ada@example.com")).toBeUndefined()
    const lines = error.mock.calls.map((call) => String(call[0]))
    const failed = lines.map((line) => JSON.parse(line) as Record<string, unknown>).find((entry) => entry["message"] === "strava_revoke_failed")
    expect(failed?.["user_id"]).toBe(userId)
    expect(failed?.["result"]).toBe("unavailable")
    expect(lines.join("\n")).not.toContain("refresh-from-exchange")
  })

  test("a wrong password revokes nothing and keeps the connection", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token)
    const userId = await userIdOf(context, "ada@example.com")

    const response = await deleteAccount(context, token, "wrong password")
    await context.settle()

    expect(response.status).toBe(403)
    expect(context.strava.revoked).toEqual([])
    expect(await connectionOf(context, userId)).toBeDefined()
  })

  test("a User without a connection triggers no Strava call", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await deleteAccount(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(context.strava.revoked).toEqual([])
  })

  test("only the deleted User's grant is revoked", async () => {
    const context = setup({ exchangeCode: (code) => ({ kind: "ok", data: { ...okExchange, refreshToken: `refresh-${code}` } }) })
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token, "a")
    await connect(context, b.token, "b")
    const bobId = await userIdOf(context, "bob@example.com")

    await deleteAccount(context, a.token)
    await context.settle()

    expect(context.strava.revoked).toEqual(["refresh-a"])
    expect(await connectionOf(context, bobId)).toBeDefined()
  })
})
