import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import type { StravaConfig } from "../../../src/shared/config"
import { ErrorResponse } from "../../../src/shared/errors"
import { StravaStatusResponse } from "../../../src/strava/routes/connection-routes"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"

const configured: StravaConfig = { mode: "strava", clientId: "12345", clientSecret: "client-secret", tokenKey: "unused-here" }
const disabled: StravaConfig = { mode: "disabled", missing: ["STRAVA_CLIENT_ID"] }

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

const setup = (stravaConfig: StravaConfig) => {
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
    stravaConfig,
  })
  return { app, recording, repositories }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

describe("every /v1/strava route", () => {
  test.each([
    ["GET", "/v1/strava"],
    ["POST", "/v1/strava/connection"],
    ["DELETE", "/v1/strava/connection"],
    ["GET", "/v1/strava/activities"],
    ["POST", "/v1/strava/activities"],
  ])("%s %s answers 401 without a session, configured or not (AC23)", async (method, path) => {
    for (const stravaConfig of [configured, disabled]) {
      const { app } = setup(stravaConfig)

      const response = await app.request(path, { method })

      expect(response.status).toBe(401)
      expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
    }
  })
})

describe("GET /v1/strava", () => {
  test("answers unavailable and logs no error when Strava is not configured (AC2)", async () => {
    const context = setup(disabled)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await context.app.request("/v1/strava", { headers: bearer(token) })

    expect(response.status).toBe(200)
    expect(StravaStatusResponse.parse(await response.json())).toEqual({ status: "unavailable" })
    expect(error).not.toHaveBeenCalled()
  })

  test("answers unavailable when no Strava config is given at all", async () => {
    const recording = createRecordingMailer()
    const app = createApp({
      checkDatabase: async () => {},
      ...createInMemoryRepositories(),
      mailer: recording.mailer,
      now: () => new Date("2026-01-01T00:00:00Z"),
      appBaseUrl: "https://harness.example.com",
      cookieSecure: true,
      clientAddress: () => "unknown",
    })
    const { token } = await signUpVerified(app, recording)

    const response = await app.request("/v1/strava", { headers: bearer(token) })

    expect(response.status).toBe(200)
    expect(StravaStatusResponse.parse(await response.json())).toEqual({ status: "unavailable" })
  })

  test("answers disconnected with the authorize URL, without state, when configured and not linked (AC3, AC4)", async () => {
    const context = setup(configured)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await context.app.request("/v1/strava", { headers: bearer(token) })

    expect(response.status).toBe(200)
    const body = StravaStatusResponse.parse(await response.json())
    if (body.status !== "disconnected") throw new Error(`expected disconnected, got ${body.status}`)
    const url = new URL(body.authorizeUrl)
    expect(url.origin + url.pathname).toBe("https://www.strava.com/oauth/authorize")
    expect(url.searchParams.get("client_id")).toBe("12345")
    expect(url.searchParams.get("redirect_uri")).toBe("https://harness.example.com/activities")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("approval_prompt")).toBe("auto")
    expect(url.searchParams.get("scope")).toBe("activity:read_all,activity:write")
    expect(url.searchParams.has("state")).toBe(false)
    expect(JSON.stringify(body)).not.toContain("client-secret")
  })

  test("answers the mobile authorize URL with client=mobile when not linked (AC4, D24)", async () => {
    const context = setup(configured)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await context.app.request("/v1/strava?client=mobile", { headers: bearer(token) })

    expect(response.status).toBe(200)
    const body = StravaStatusResponse.parse(await response.json())
    if (body.status !== "disconnected") throw new Error(`expected disconnected, got ${body.status}`)
    const url = new URL(body.authorizeUrl)
    expect(url.origin + url.pathname).toBe("https://www.strava.com/oauth/mobile/authorize")
    expect(url.searchParams.get("client_id")).toBe("12345")
    expect(url.searchParams.get("redirect_uri")).toBe("harness://harness.example.com/strava")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("approval_prompt")).toBe("auto")
    expect(url.searchParams.get("scope")).toBe("activity:read_all,activity:write")
    expect(url.searchParams.has("state")).toBe(false)
  })

  test("refuses an unknown client value with invalid_input (D24)", async () => {
    const context = setup(configured)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await context.app.request("/v1/strava?client=desktop", { headers: bearer(token) })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
  })

  test("client=mobile still answers unavailable when Strava is not configured (D24)", async () => {
    const context = setup(disabled)
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await context.app.request("/v1/strava?client=mobile", { headers: bearer(token) })

    expect(response.status).toBe(200)
    expect(StravaStatusResponse.parse(await response.json())).toEqual({ status: "unavailable" })
  })

  test("client=mobile still answers connected when the user has a connection (D24)", async () => {
    const context = setup(configured)
    const { token } = await signUpVerified(context.app, context.recording)
    const user = await context.repositories.userRepository.findByEmail("ada@example.com")
    await context.repositories.stravaConnectionRepository.upsert({
      userId: user?.id ?? "missing",
      athleteId: "9001",
      accessToken: "v1.a",
      refreshToken: "v1.r",
      expiresAt: new Date("2026-01-01T06:00:00Z"),
      scope: "activity:read_all,activity:write",
      now: new Date("2026-01-01T00:00:00Z"),
    })

    const response = await context.app.request("/v1/strava?client=mobile", { headers: bearer(token) })

    expect(response.status).toBe(200)
    expect(StravaStatusResponse.parse(await response.json())).toEqual({ status: "connected" })
  })

  test("answers connected, with no authorize URL, when the user already has a connection (AC20)", async () => {
    const context = setup(configured)
    const { token } = await signUpVerified(context.app, context.recording)
    const user = await context.repositories.userRepository.findByEmail("ada@example.com")
    await context.repositories.stravaConnectionRepository.upsert({
      userId: user?.id ?? "missing",
      athleteId: "9001",
      accessToken: "v1.a",
      refreshToken: "v1.r",
      expiresAt: new Date("2026-01-01T06:00:00Z"),
      scope: "activity:read_all,activity:write",
      now: new Date("2026-01-01T00:00:00Z"),
    })

    const response = await context.app.request("/v1/strava", { headers: bearer(token) })

    expect(response.status).toBe(200)
    expect(StravaStatusResponse.parse(await response.json())).toEqual({ status: "connected" })
  })

  test("each signed-in user sees only their own connection (AC23)", async () => {
    const context = setup(configured)
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await signUpVerified(context.app, context.recording, "bob@example.com")
    const userB = await context.repositories.userRepository.findByEmail("bob@example.com")
    await context.repositories.stravaConnectionRepository.upsert({
      userId: userB?.id ?? "missing",
      athleteId: "1",
      accessToken: "v1.a",
      refreshToken: "v1.r",
      expiresAt: new Date("2026-01-01T06:00:00Z"),
      scope: "x",
      now: new Date("2026-01-01T00:00:00Z"),
    })

    const forA = await context.app.request("/v1/strava", { headers: bearer(a.token) })
    const forB = await context.app.request("/v1/strava", { headers: bearer(b.token) })

    expect(forA.status).toBe(200)
    expect(StravaStatusResponse.parse(await forA.json()).status).toBe("disconnected")
    expect(forB.status).toBe(200)
    expect(StravaStatusResponse.parse(await forB.json())).toEqual({ status: "connected" })
  })
})
