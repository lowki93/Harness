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

    expect(await client.revoke("access-token-old")).toEqual({ kind: "ok", data: null })

    expect(calls[0]?.url).toBe("https://www.strava.com/oauth/revoke")
    expect(calls[0]?.method).toBe("POST")
    expect(calls[0]?.headers.get("authorization")).toBe(`Basic ${Buffer.from("12345:client-secret-xyz").toString("base64")}`)
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({ token: "access-token-old" })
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

describe("createStravaHttpClient logging", () => {
  test("logs a failed call by reason and status, never a token, code or secret", async () => {
    const { client } = setup(() => ({ kind: "http", status: 503, body: { message: "access-token-old refresh-token-old the-code" } }))

    await client.exchangeCode("the-code")
    await client.refresh("refresh-token-old")
    await client.revoke("access-token-old")

    const output = logged()
    expect(output).toContain("strava_call_failed")
    expect(output).toContain("server_error")
    for (const secret of ["the-code", "refresh-token-old", "access-token-old", "client-secret-xyz"]) expect(output).not.toContain(secret)
  })

  test("logs a network failure without the error text", async () => {
    const { client } = setup(() => ({ kind: "network" }))

    await client.revoke("access-token-old")

    expect(logged()).toContain("unreachable")
    expect(logged()).not.toContain("access-token-old")
  })
})
