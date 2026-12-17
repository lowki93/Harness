import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import type { StravaConfig } from "../../../src/shared/config"
import { ErrorResponse } from "../../../src/shared/errors"
import { StravaActivity, StravaActivityList } from "../../../src/strava/routes/activity-routes"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"
import { createFakeStravaClient, okActivity, okExchange } from "../fakes/fake-strava-client"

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

type Answers = Pick<NonNullable<Parameters<typeof createFakeStravaClient>[0]>, "listActivities" | "createActivity">

const setup = (stravaConfig: StravaConfig = configured, answers: Answers = {}) => {
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const strava = createFakeStravaClient({
    // Each code gives its own tokens, so a test can tell whose token reached Strava.
    exchangeCode: (code) => ({ kind: "ok", data: { ...okExchange, accessToken: `access-${code}`, refreshToken: `refresh-${code}` } }),
    ...answers,
  })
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
  })
  return { app, recording, repositories, strava }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })
const connect = (context: ReturnType<typeof setup>, token: string, code: string) =>
  context.app.request("/v1/strava/connection", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify({ code, scope: both }),
  })
const list = (context: ReturnType<typeof setup>, token: string) => context.app.request("/v1/strava/activities", { headers: bearer(token) })
const create = (context: ReturnType<typeof setup>, token: string, body: unknown) =>
  context.app.request("/v1/strava/activities", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(token) },
    body: JSON.stringify(body),
  })

const valid = { name: "Evening ride", sportType: "Ride", startDate: "2025-12-31T18:00:00+01:00", elapsedTime: 3600, distance: 20_000, description: "Easy" }

const connected = async (stravaConfig: StravaConfig = configured, answers: Answers = {}) => {
  const context = setup(stravaConfig, answers)
  const { token } = await signUpVerified(context.app, context.recording)
  await connect(context, token, "ada")
  return { ...context, token }
}

describe("GET /v1/strava/activities", () => {
  test("answers 200 with Strava's activities in order, private ones included (AC8, AC11)", async () => {
    const activities = [
      { ...okActivity, id: "2", private: true },
      { ...okActivity, id: "1", startDate: "2025-12-31T08:00:00Z" },
    ]
    const context = await connected(configured, { listActivities: () => ({ kind: "ok", data: activities }) })

    const response = await list(context, context.token)

    expect(response.status).toBe(200)
    expect(StravaActivityList.parse(await response.json())).toEqual({ activities })
    expect(context.strava.listed).toEqual(["access-ada"])
  })

  test("answers 200 with an empty list", async () => {
    const context = await connected(configured, { listActivities: () => ({ kind: "ok", data: [] }) })

    const response = await list(context, context.token)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ activities: [] })
  })

  test("answers 409 strava_not_connected without a row (D31)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await list(context, token)

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_not_connected")
    expect(context.strava.listed).toEqual([])
  })

  test("answers 409 strava_connection_ended, deletes the row and logs it when Strava answers 401 (AC17)", async () => {
    const context = await connected(configured, { listActivities: () => ({ kind: "unauthorized" }) })

    const response = await list(context, context.token)

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_connection_ended")
    const user = await context.repositories.userRepository.findByEmail("ada@example.com")
    expect(await context.repositories.stravaConnectionRepository.findByUserId(user?.id ?? "missing")).toBeUndefined()
    expect(info.mock.calls.map((call) => String(call[0])).join("\n")).toContain("strava_connection_ended")
    expect((await list(context, context.token)).status).toBe(409)
    expect(ErrorResponse.parse(await (await list(context, context.token)).json()).code).toBe("strava_not_connected")
  })

  test.each([
    [{ kind: "unavailable", reason: "rate_limited", status: "429" }],
    [{ kind: "unavailable", reason: "server_error", status: "502" }],
    [{ kind: "unavailable", reason: "unreachable", status: "none" }],
    [{ kind: "unavailable", reason: "timeout", status: "none" }],
  ] as const)("answers 503 strava_unavailable and logs strava_call_failed for %j (AC16)", async (outcome) => {
    const context = await connected(configured, { listActivities: () => outcome })

    const response = await list(context, context.token)

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_unavailable")
    expect(error.mock.calls.map((call) => String(call[0])).join("\n")).toContain("strava_call_failed")
  })

  test("answers 503 strava_unavailable when Strava is not configured (AC2)", async () => {
    const context = setup(disabled)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await list(context, token)

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_unavailable")
  })

  test("never uses one User's token for another (AC23)", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token, "ada")
    await connect(context, b.token, "bob")

    await list(context, b.token)
    await list(context, a.token)

    expect(context.strava.listed).toEqual(["access-bob", "access-ada"])
  })

  test("a Strava 401 ends only the caller's own connection (AC17, AC23)", async () => {
    const context = setup(configured, {
      listActivities: (token) => (token === "access-ada" ? { kind: "unauthorized" } : { kind: "ok", data: [okActivity] }),
    })
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token, "ada")
    await connect(context, b.token, "bob")

    const ended = await list(context, a.token)

    expect(ended.status).toBe(409)
    expect(ErrorResponse.parse(await ended.json()).code).toBe("strava_connection_ended")
    const bob = await context.repositories.userRepository.findByEmail("bob@example.com")
    expect(await context.repositories.stravaConnectionRepository.findByUserId(bob?.id ?? "missing")).toBeDefined()
    const kept = await list(context, b.token)
    expect(kept.status).toBe(200)
    expect(context.strava.listed.at(-1)).toBe("access-bob")
  })

  test("a User without a connection never borrows another's (AC23)", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token, "ada")

    const response = await list(context, b.token)

    expect(response.status).toBe(409)
    expect(context.strava.listed).toEqual([])
  })
})

describe("POST /v1/strava/activities", () => {
  test("answers 201 with the created activity and sends Strava the derived local time (AC14)", async () => {
    const context = await connected()

    const response = await create(context, context.token, valid)

    expect(response.status).toBe(201)
    expect(StravaActivity.parse(await response.json()).name).toBe("Evening ride")
    expect(context.strava.created).toEqual([
      {
        accessToken: "access-ada",
        activity: { name: "Evening ride", sportType: "Ride", startDateLocal: "2025-12-31T18:00:00", elapsedTime: 3600, distance: 20_000, description: "Easy" },
      },
    ])
  })

  test("accepts a minimal activity and trims the name", async () => {
    const context = await connected()

    const response = await create(context, context.token, { name: "  Run  ", sportType: "Run", startDate: "2025-12-31T18:00:00Z", elapsedTime: 60 })

    expect(response.status).toBe(201)
    expect(context.strava.created[0]?.activity.name).toBe("Run")
  })

  test("accepts a distance of zero and a start 5 minutes ahead (D28, D32)", async () => {
    const context = await connected()

    const response = await create(context, context.token, { ...valid, distance: 0, startDate: "2026-01-01T00:05:00Z" })

    expect(response.status).toBe(201)
  })

  test.each([
    ["an empty name", { name: "" }],
    ["a blank name", { name: "   " }],
    ["a name over 255 characters", { name: "n".repeat(256) }],
    ["an unknown sport", { sportType: "Skydiving" }],
    ["a missing sport", { sportType: undefined }],
    ["a start without an offset", { startDate: "2025-12-31T18:00:00" }],
    ["a start that is not a date", { startDate: "yesterday" }],
    ["a start more than 5 minutes ahead", { startDate: "2026-01-01T00:05:01Z" }],
    ["a zero duration", { elapsedTime: 0 }],
    ["a negative duration", { elapsedTime: -5 }],
    ["a fractional duration", { elapsedTime: 60.5 }],
    ["a text duration", { elapsedTime: "60" }],
    ["a negative distance", { distance: -1 }],
    ["a description over 2000 characters", { description: "d".repeat(2001) }],
  ])("answers 400 invalid_input for %s and calls Strava not at all (AC13)", async (_name, change) => {
    const context = await connected()

    const response = await create(context, context.token, { ...valid, ...change })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
    expect(context.strava.created).toEqual([])
  })

  test("accepts the limits: a name of 255, a description of 2000 (AC13)", async () => {
    const context = await connected()

    const response = await create(context, context.token, { ...valid, name: "n".repeat(255), description: "d".repeat(2000) })

    expect(response.status).toBe(201)
  })

  test("answers 409 strava_not_connected without a row (D31)", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await create(context, token, { ...valid, startDate: "2025-12-31T18:00:00Z" })

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_not_connected")
    expect(context.strava.created).toEqual([])
  })

  test("answers 409 strava_connection_ended and deletes the row when Strava answers 401 (AC17)", async () => {
    const context = await connected(configured, { createActivity: () => ({ kind: "unauthorized" }) })

    const response = await create(context, context.token, valid)

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_connection_ended")
    const user = await context.repositories.userRepository.findByEmail("ada@example.com")
    expect(await context.repositories.stravaConnectionRepository.findByUserId(user?.id ?? "missing")).toBeUndefined()
  })

  test("answers 503 strava_unavailable and logs no activity name (AC15, D29)", async () => {
    const context = await connected(configured, { createActivity: () => ({ kind: "unavailable", reason: "server_error", status: "500" }) })

    const response = await create(context, context.token, { ...valid, name: "Secret ride" })

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json()).code).toBe("strava_unavailable")
    const logs = [...info.mock.calls, ...error.mock.calls].map((call) => String(call[0])).join("\n")
    expect(logs).toContain("strava_call_failed")
    expect(logs).not.toContain("Secret ride")
    expect(logs).not.toContain("access-ada")
  })

  test("answers 503 strava_unavailable when Strava is not configured (AC2)", async () => {
    const context = setup(disabled)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await create(context, token, valid)

    expect(response.status).toBe(503)
  })

  test("never uses one User's token for another (AC23)", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    await connect(context, a.token, "ada")
    await connect(context, b.token, "bob")

    await create(context, b.token, valid)

    expect(context.strava.created.map((call) => call.accessToken)).toEqual(["access-bob"])
  })
})
