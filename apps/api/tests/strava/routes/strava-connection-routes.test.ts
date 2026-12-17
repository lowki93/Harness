import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import type { StravaConfig } from "../../../src/shared/config"
import { ErrorResponse } from "../../../src/shared/errors"
import type { StravaOutcome, StravaExchange } from "../../../src/shared/strava-client"
import { createTokenCipher } from "../../../src/shared/token-cipher"
import { StravaStatusResponse } from "../../../src/strava/routes/connection-routes"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, postJson, signUpVerified } from "../../identity/services/support"
import { createFakeStravaClient } from "../fakes/fake-strava-client"

const tokenKey = Buffer.alloc(32, 7).toString("base64")
const configured: StravaConfig = { mode: "strava", clientId: "12345", clientSecret: "client-secret", tokenKey }
const disabled: StravaConfig = { mode: "disabled", missing: ["STRAVA_CLIENT_ID"] }
const both = "activity:read_all,activity:write"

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

const setup = (stravaConfig: StravaConfig = configured, exchangeCode?: (code: string) => StravaOutcome<StravaExchange>) => {
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const strava = createFakeStravaClient(exchangeCode === undefined ? {} : { exchangeCode })
  const background: Promise<unknown>[] = []
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    stravaConfig,
    stravaClient: strava.client,
    background: (task) => void background.push(task),
  })
  return { app, recording, repositories, strava, settle: () => Promise.all(background) }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })
const connect = (context: ReturnType<typeof setup>, token: string, body: unknown) =>
  context.app.request("/v1/strava/connection", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify(body),
  })
const disconnect = (context: ReturnType<typeof setup>, token: string) =>
  context.app.request("/v1/strava/connection", { method: "DELETE", headers: bearer(token) })
const statusOf = async (context: ReturnType<typeof setup>, token: string) =>
  StravaStatusResponse.parse(await (await context.app.request("/v1/strava", { headers: bearer(token) })).json()).status

describe("POST /v1/strava/connection", () => {
  test("stores the connection encrypted and then GET /v1/strava answers connected (AC5, AC20)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await connect(context, token, { code: "the-code", scope: both })

    expect(response.status).toBe(204)
    expect(context.strava.exchanged).toEqual(["the-code"])
    expect(await statusOf(context, token)).toBe("connected")
    const user = await context.repositories.userRepository.findByEmail("ada@example.com")
    const row = await context.repositories.stravaConnectionRepository.findByUserId(user?.id ?? "missing")
    expect(row?.accessToken).not.toContain("access-from-exchange")
    expect(await createTokenCipher(tokenKey).open(row?.accessToken ?? "", user?.id ?? "")).toBe("access-from-exchange")
    const logged = info.mock.calls.map((call) => String(call[0])).join("\n")
    expect(logged).toContain("strava_connected")
    expect(logged).not.toContain("the-code")
    expect(logged).not.toContain("access-from-exchange")
  })

  test("answers 400 strava_scope_missing and stores nothing when a permission is unchecked (AC7)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await connect(context, token, { code: "c", scope: "activity:read_all" })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_scope_missing")
    expect(context.strava.exchanged).toEqual([])
    expect(await statusOf(context, token)).toBe("disconnected")
  })

  test("answers 400 invalid_input when Strava rejects the code (AC15)", async () => {
    const context = setup(configured, () => ({ kind: "rejected" }))
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await connect(context, token, { code: "bad", scope: both })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
    expect(await statusOf(context, token)).toBe("disconnected")
  })

  test("answers 503 strava_unavailable when Strava does not answer (AC15)", async () => {
    const context = setup(configured, () => ({ kind: "unavailable", reason: "timeout", status: "none" }))
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await connect(context, token, { code: "c", scope: both })

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_unavailable")
    expect(await statusOf(context, token)).toBe("disconnected")
  })

  test("answers 503 strava_unavailable when Strava is not configured (AC2)", async () => {
    const context = setup(disabled)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await connect(context, token, { code: "c", scope: both })

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_unavailable")
    expect(context.strava.exchanged).toEqual([])
  })

  test.each([
    ["a missing code", { scope: both }],
    ["an empty code", { code: "", scope: both }],
    ["a missing scope", { code: "c" }],
    ["a code over 255 characters", { code: "c".repeat(256), scope: both }],
    ["a scope over 255 characters", { code: "c", scope: "s".repeat(256) }],
  ])("answers 400 invalid_input for %s", async (_name, body) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await connect(context, token, body)

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
    expect(context.strava.exchanged).toEqual([])
  })

  test("a user reconnecting replaces their own connection only (AC23)", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")

    expect((await connect(context, a.token, { code: "c", scope: both })).status).toBe(204)

    expect(await statusOf(context, a.token)).toBe("connected")
    expect(await statusOf(context, b.token)).toBe("disconnected")
  })

  test("answers 401 to a body-less request without a session", async () => {
    const context = setup()

    const response = await postJson(context.app, "/v1/strava/connection", { code: "c", scope: both })

    expect(response.status).toBe(401)
  })
})

describe("DELETE /v1/strava/connection", () => {
  test("forgets the connection and revokes on Strava in the background (AC18)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await connect(context, token, { code: "c", scope: both })

    const response = await disconnect(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(await statusOf(context, token)).toBe("disconnected")
    expect(context.strava.revoked).toEqual(["refresh-from-exchange"])
    expect(info.mock.calls.map((call) => String(call[0])).join("\n")).toContain("strava_disconnected")
  })

  test("answers 204 when nothing is connected", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await disconnect(context, token)

    expect(response.status).toBe(204)
    expect(context.strava.revoked).toEqual([])
  })

  test("answers 503 strava_unavailable when Strava is not configured (AC2)", async () => {
    const context = setup(disabled)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await disconnect(context, token)

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_unavailable")
  })

  test("only forgets the caller's own connection (AC23)", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token, { code: "c", scope: both })
    await connect(context, b.token, { code: "c", scope: both })

    await disconnect(context, a.token)

    expect(await statusOf(context, a.token)).toBe("disconnected")
    expect(await statusOf(context, b.token)).toBe("connected")
  })
})
