import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createStravaHttpClient } from "../../src/shared/strava-http-client"
import { createFakeStravaFetch, type FakeStravaAnswer, type FakeStravaCall } from "./fakes/fake-strava-fetch"

const config = { clientId: "12345", clientSecret: "client-secret-xyz" }

const tokenBody = {
  token_type: "Bearer",
  expires_at: 1_767_268_800,
  refresh_token: "refresh-token-new",
  access_token: "access-token-new",
  athlete: { id: 9001 },
}

const setup = (answer: (call: FakeStravaCall) => FakeStravaAnswer) => {
  const fake = createFakeStravaFetch(answer)
  return { ...fake, client: createStravaHttpClient(config, { fetch: fake.fetch, timeoutMs: 50 }) }
}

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

const logged = () => [...info.mock.calls, ...error.mock.calls].map((call) => String(call[0])).join("\n")

describe("createStravaHttpClient exchangeCode", () => {
  test("posts the code with the client credentials and maps the tokens", async () => {
    const { client, calls } = setup(() => ({ kind: "ok", body: tokenBody }))

    const outcome = await client.exchangeCode("the-code")

    expect(outcome).toEqual({
      kind: "ok",
      data: { accessToken: "access-token-new", refreshToken: "refresh-token-new", expiresAt: new Date(1_767_268_800_000), athleteId: "9001" },
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe("https://www.strava.com/oauth/token")
    expect(calls[0]?.method).toBe("POST")
    const form = new URLSearchParams(calls[0]?.body)
    expect(Object.fromEntries(form)).toEqual({ client_id: "12345", client_secret: "client-secret-xyz", code: "the-code", grant_type: "authorization_code" })
  })

  test("answers unavailable when a 2xx body is not a token response", async () => {
    const { client } = setup(() => ({ kind: "ok", body: { nope: true } }))

    expect(await client.exchangeCode("c")).toEqual({ kind: "unavailable", reason: "malformed", status: "200" })
  })

  test.each([
    [401, { kind: "unauthorized" }],
    [400, { kind: "rejected" }],
    [403, { kind: "rejected" }],
    [429, { kind: "unavailable", reason: "rate_limited", status: "429" }],
    [500, { kind: "unavailable", reason: "server_error", status: "500" }],
    [503, { kind: "unavailable", reason: "server_error", status: "503" }],
  ] as const)("maps HTTP %s", async (status, expected) => {
    const { client } = setup(() => ({ kind: "http", status }))

    expect(await client.exchangeCode("c")).toEqual(expected)
  })

  test("answers unavailable on a network error without throwing", async () => {
    const { client } = setup(() => ({ kind: "network" }))

    expect(await client.exchangeCode("c")).toEqual({ kind: "unavailable", reason: "unreachable", status: "none" })
  })

  test("answers unavailable when Strava does not answer in time", async () => {
    const { client } = setup(() => ({ kind: "slow" }))

    expect(await client.exchangeCode("c")).toEqual({ kind: "unavailable", reason: "timeout", status: "none" })
  })
})

describe("createStravaHttpClient refresh", () => {
  test("posts the refresh token and maps the rotated pair", async () => {
    const { client, calls } = setup(() => ({ kind: "ok", body: tokenBody }))

    const outcome = await client.refresh("refresh-token-old")

    expect(outcome).toEqual({
      kind: "ok",
      data: { accessToken: "access-token-new", refreshToken: "refresh-token-new", expiresAt: new Date(1_767_268_800_000) },
    })
    expect(calls[0]?.url).toBe("https://www.strava.com/oauth/token")
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({
      client_id: "12345",
      client_secret: "client-secret-xyz",
      refresh_token: "refresh-token-old",
      grant_type: "refresh_token",
    })
  })

  test.each([
    [401, { kind: "unauthorized" }],
    [400, { kind: "rejected" }],
    [500, { kind: "unavailable", reason: "server_error", status: "500" }],
  ] as const)("maps HTTP %s", async (status, expected) => {
    const { client } = setup(() => ({ kind: "http", status }))

    expect(await client.refresh("r")).toEqual(expected)
  })
})

describe("createStravaHttpClient revoke", () => {
  test("posts the token with Basic client credentials", async () => {
    const { client, calls } = setup(() => ({ kind: "ok" }))

    expect(await client.revoke("refresh-token-old")).toEqual({ kind: "ok", data: null })

    expect(calls[0]?.url).toBe("https://www.strava.com/oauth/revoke")
    expect(calls[0]?.method).toBe("POST")
    expect(calls[0]?.headers.get("authorization")).toBe(`Basic ${Buffer.from("12345:client-secret-xyz").toString("base64")}`)
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({ token: "refresh-token-old", token_type_hint: "refresh_token" })
  })

  test.each([
    [401, { kind: "unauthorized" }],
    [400, { kind: "rejected" }],
    [503, { kind: "unavailable", reason: "server_error", status: "503" }],
  ] as const)("maps HTTP %s", async (status, expected) => {
    const { client } = setup(() => ({ kind: "http", status }))

    expect(await client.revoke("t")).toEqual(expected)
  })
})

const stravaActivity = {
  id: 12345678987,
  name: "Morning run",
  sport_type: "Run",
  type: "Run",
  start_date: "2026-01-01T08:00:00Z",
  start_date_local: "2026-01-01T09:00:00Z",
  distance: 5000.5,
  elapsed_time: 1800,
  moving_time: 1700,
  private: true,
  manual: false,
}

describe("createStravaHttpClient listActivities", () => {
  test("gets the 30 latest with the bearer token and maps them in Strava's order", async () => {
    const second = { ...stravaActivity, id: 2, name: "Older", private: false, start_date: "2025-12-31T08:00:00Z" }
    const { client, calls } = setup(() => ({ kind: "ok", body: [stravaActivity, second] }))

    const outcome = await client.listActivities("access-token-1")

    expect(outcome).toEqual({
      kind: "ok",
      data: [
        { id: "12345678987", name: "Morning run", sportType: "Run", startDate: "2026-01-01T08:00:00Z", distance: 5000.5, elapsedTime: 1800, private: true },
        { id: "2", name: "Older", sportType: "Run", startDate: "2025-12-31T08:00:00Z", distance: 5000.5, elapsedTime: 1800, private: false },
      ],
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.method).toBe("GET")
    expect(calls[0]?.url).toBe("https://www.strava.com/api/v3/athlete/activities?per_page=30")
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer access-token-1")
    expect(calls[0]?.body).toBe("")
  })

  test("answers an empty list", async () => {
    const { client } = setup(() => ({ kind: "ok", body: [] }))

    expect(await client.listActivities("a")).toEqual({ kind: "ok", data: [] })
  })

  test("falls back to the legacy type when sport_type is missing", async () => {
    const { sport_type: _sport, ...legacy } = stravaActivity
    const { client } = setup(() => ({ kind: "ok", body: [{ ...legacy, type: "Ride" }] }))

    const outcome = await client.listActivities("a")

    expect(outcome.kind === "ok" ? outcome.data[0]?.sportType : undefined).toBe("Ride")
  })

  test.each([[{ nope: true }], [[{ id: 1 }]], [[{ ...stravaActivity, elapsed_time: "long" }]]])("answers malformed for the body %j", async (body) => {
    const { client } = setup(() => ({ kind: "ok", body }))

    expect(await client.listActivities("a")).toEqual({ kind: "unavailable", reason: "malformed", status: "200" })
  })

  test.each([
    [401, { kind: "unauthorized" }],
    [403, { kind: "rejected" }],
    [429, { kind: "unavailable", reason: "rate_limited", status: "429" }],
    [500, { kind: "unavailable", reason: "server_error", status: "500" }],
  ] as const)("maps HTTP %s", async (status, expected) => {
    const { client } = setup(() => ({ kind: "http", status }))

    expect(await client.listActivities("a")).toEqual(expected)
  })

  test("answers unavailable on a network error and on a timeout", async () => {
    expect(await setup(() => ({ kind: "network" })).client.listActivities("a")).toEqual({ kind: "unavailable", reason: "unreachable", status: "none" })
    expect(await setup(() => ({ kind: "slow" })).client.listActivities("a")).toEqual({ kind: "unavailable", reason: "timeout", status: "none" })
  })
})

describe("createStravaHttpClient createActivity", () => {
  const input = { name: "Evening ride", sportType: "Ride", startDateLocal: "2026-01-01T18:00:00", elapsedTime: 3600, distance: 20_000, description: "Easy" }

  test("posts the manual activity as form fields with the bearer token and maps the 201", async () => {
    const { client, calls } = setup(() => ({ kind: "http", status: 201, body: { ...stravaActivity, id: 77, name: "Evening ride", sport_type: "Ride" } }))

    const outcome = await client.createActivity("access-token-1", input)

    expect(outcome.kind).toBe("ok")
    expect(outcome.kind === "ok" ? outcome.data.id : undefined).toBe("77")
    expect(calls[0]?.method).toBe("POST")
    expect(calls[0]?.url).toBe("https://www.strava.com/api/v3/activities")
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer access-token-1")
    expect(calls[0]?.headers.get("content-type")).toBe("application/x-www-form-urlencoded")
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({
      name: "Evening ride",
      sport_type: "Ride",
      start_date_local: "2026-01-01T18:00:00",
      elapsed_time: "3600",
      distance: "20000",
      description: "Easy",
    })
  })

  test("leaves out the optional fields that were not given", async () => {
    const { client, calls } = setup(() => ({ kind: "http", status: 201, body: stravaActivity }))

    await client.createActivity("a", { name: "Run", sportType: "Run", startDateLocal: "2026-01-01T18:00:00", elapsedTime: 60 })

    expect([...new URLSearchParams(calls[0]?.body).keys()].sort()).toEqual(["elapsed_time", "name", "sport_type", "start_date_local"])
  })

  test.each([
    [401, { kind: "unauthorized" }],
    [400, { kind: "rejected" }],
    [429, { kind: "unavailable", reason: "rate_limited", status: "429" }],
    [503, { kind: "unavailable", reason: "server_error", status: "503" }],
  ] as const)("maps HTTP %s", async (status, expected) => {
    const { client } = setup(() => ({ kind: "http", status }))

    expect(await client.createActivity("a", input)).toEqual(expected)
  })

  test("answers malformed when the 201 is not an activity", async () => {
    const { client } = setup(() => ({ kind: "http", status: 201, body: { nope: true } }))

    expect(await client.createActivity("a", input)).toEqual({ kind: "unavailable", reason: "malformed", status: "201" })
  })
})

describe("createStravaHttpClient logging", () => {
  test("logs nothing itself: the service knows the user and logs the outcome", async () => {
    const { client } = setup(() => ({ kind: "http", status: 503 }))

    await client.exchangeCode("the-code")
    await client.refresh("refresh-token-old")
    await client.revoke("refresh-token-old")
    await client.listActivities("access-token-1")
    await client.createActivity("access-token-1", { name: "Secret name", sportType: "Run", startDateLocal: "2026-01-01T18:00:00", elapsedTime: 60 })

    expect(logged()).toBe("")
  })
})
