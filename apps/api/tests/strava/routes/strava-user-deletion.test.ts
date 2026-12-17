import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import type { StravaConfig } from "../../../src/shared/config"
import type { StravaOutcome } from "../../../src/shared/strava-client"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"
import { createFakeStravaClient } from "../fakes/fake-strava-client"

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

const setup = (revoke?: (token: string) => StravaOutcome<null>) => {
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const strava = createFakeStravaClient(revoke === undefined ? {} : { revoke })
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
const connect = (context: ReturnType<typeof setup>, token: string) =>
  context.app.request("/v1/strava/connection", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify({ code: "c", scope: both }),
  })
const deleteAccount = (context: ReturnType<typeof setup>, token: string, currentPassword = password) =>
  context.app.request("/v1/users/me/delete", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify({ currentPassword }),
  })
const connectionOf = async (context: ReturnType<typeof setup>, email = "ada@example.com") => {
  const user = await context.repositories.userRepository.findByEmail(email)
  return context.repositories.stravaConnectionRepository.findByUserId(user?.id ?? "missing")
}

describe("POST /v1/users/me/delete with a Strava connection (AC19)", () => {
  test("removes the connection and revokes the refresh token on Strava in the background", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token)
    expect(await connectionOf(context)).toBeDefined()

    const response = await deleteAccount(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(await connectionOf(context)).toBeUndefined()
    expect(context.strava.revoked).toEqual(["refresh-from-exchange"])
  })

  test("a revoke Strava refuses is logged by user and result, and the deletion still succeeds", async () => {
    const context = setup(() => ({ kind: "unavailable", reason: "server_error", status: "500" }))
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token)

    const response = await deleteAccount(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(await context.repositories.userRepository.findByEmail("ada@example.com")).toBeUndefined()
    const logged = error.mock.calls.map((call) => String(call[0])).join("\n")
    expect(logged).toContain("strava_revoke_failed")
    expect(logged).not.toContain("refresh-from-exchange")
  })

  test("a wrong password revokes nothing and keeps the connection", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token)

    const response = await deleteAccount(context, token, "wrong password")
    await context.settle()

    expect(response.status).toBe(403)
    expect(context.strava.revoked).toEqual([])
    expect(await connectionOf(context)).toBeDefined()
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
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token)
    await connect(context, b.token)

    await deleteAccount(context, a.token)
    await context.settle()

    expect(context.strava.revoked).toHaveLength(1)
    expect(await connectionOf(context, "bob@example.com")).toBeDefined()
  })
})
