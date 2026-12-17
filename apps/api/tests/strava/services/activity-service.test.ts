import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import type { StravaConfig } from "../../../src/shared/config"
import { createTokenCipher } from "../../../src/shared/token-cipher"
import type { NewStravaActivity } from "../../../src/strava/domain/strava-activity"
import { createActivityService } from "../../../src/strava/services/activity-service"
import { createConnectionService } from "../../../src/strava/services/connection-service"
import { createFakeStravaClient, okActivity } from "../fakes/fake-strava-client"
import { createInMemoryStravaConnectionRepository } from "../fakes/in-memory-strava-connection-repository"

const tokenKey = Buffer.alloc(32, 7).toString("base64")
const configured: StravaConfig = { mode: "strava", clientId: "12345", clientSecret: "client-secret", tokenKey }
const disabled: StravaConfig = { mode: "disabled", missing: ["STRAVA_CLIENT_ID"] }
const cipher = createTokenCipher(tokenKey)
const start = new Date("2026-01-01T12:00:00Z")
const userId = "user-1"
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

const logged = (mock: Mock<typeof console.info>) => mock.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)

const newActivity: NewStravaActivity = {
  name: "Secret evening ride",
  sportType: "Ride",
  startDate: "2026-01-01T13:30:00+02:00",
  elapsedTime: 3600,
  distance: 20_000,
  description: "Private notes",
}

const setup = (config: StravaConfig = configured, answers: Parameters<typeof createFakeStravaClient>[0] = {}) => {
  const connections = createInMemoryStravaConnectionRepository(() => {})
  const fake = createFakeStravaClient(answers)
  const connection = createConnectionService({ config, connections, appBaseUrl: "https://h.example.com", strava: fake.client, now: () => start })
  const service = createActivityService({ connection, strava: fake.client, now: () => start })
  const store = async (id: string = userId, accessToken = "access-1") =>
    connections.upsert({
      userId: id,
      athleteId: "9001",
      accessToken: await cipher.seal(accessToken, id),
      refreshToken: await cipher.seal(`refresh-${id}`, id),
      expiresAt: new Date("2026-01-01T18:00:00Z"),
      scope: both,
      now: start,
    })
  return { service, connections, store, ...fake }
}

describe("list", () => {
  test("returns the activities Strava answered, using the User's access token (AC8, AC11)", async () => {
    const { service, store, listed } = setup()
    await store()

    expect(await service.list(userId)).toEqual({ kind: "ok", activities: [okActivity] })

    expect(listed).toEqual(["access-1"])
  })

  test("answers not_connected without calling Strava when there is no row (D31)", async () => {
    const { service, listed } = setup()

    expect(await service.list(userId)).toEqual({ kind: "not_connected" })

    expect(listed).toEqual([])
  })

  test("answers unavailable when Strava is not configured", async () => {
    const { service, listed } = setup(disabled)

    expect(await service.list(userId)).toEqual({ kind: "unavailable" })

    expect(listed).toEqual([])
  })

  test("uses each User's own token (AC23)", async () => {
    const { service, store, listed } = setup()
    await store("user-a", "access-a")
    await store("user-b", "access-b")

    await service.list("user-b")
    await service.list("user-a")

    expect(listed).toEqual(["access-b", "access-a"])
  })

  test("deletes the connection and logs strava_connection_ended when Strava answers 401 (AC17)", async () => {
    const { service, store, connections } = setup(configured, { listActivities: () => ({ kind: "unauthorized" }) })
    await store()

    expect(await service.list(userId)).toEqual({ kind: "ended" })

    expect(await connections.findByUserId(userId)).toBeUndefined()
    expect(logged(info).filter((entry) => entry["message"] === "strava_connection_ended")).toHaveLength(1)
  })

  test.each([
    [{ kind: "unavailable", reason: "rate_limited", status: "429" }],
    [{ kind: "unavailable", reason: "server_error", status: "503" }],
    [{ kind: "unavailable", reason: "timeout", status: "none" }],
  ] as const)("answers unavailable and logs strava_call_failed with the user id for %j (AC16)", async (outcome) => {
    const { service, store, connections } = setup(configured, { listActivities: () => outcome })
    await store()

    expect(await service.list(userId)).toEqual({ kind: "unavailable" })

    const failures = logged(error).filter((entry) => entry["message"] === "strava_call_failed")
    expect(failures).toHaveLength(1)
    expect(failures[0]).toMatchObject({ user_id: userId, call: "list_activities", reason: outcome.reason, status: outcome.status })
    expect(await connections.findByUserId(userId)).toBeDefined()
  })

  test("answers unavailable and logs strava_call_refused when Strava refuses the call", async () => {
    const { service, store } = setup(configured, { listActivities: () => ({ kind: "rejected" }) })
    await store()

    expect(await service.list(userId)).toEqual({ kind: "unavailable" })

    expect(logged(error).filter((entry) => entry["message"] === "strava_call_refused")[0]).toMatchObject({
      user_id: userId,
      call: "list_activities",
      result: "rejected",
    })
  })
})

describe("create", () => {
  test("creates the activity with the local start time derived from the offset (AC14, D28)", async () => {
    const { service, store, created } = setup()
    await store()

    const result = await service.create(userId, newActivity)

    expect(result).toEqual({ kind: "ok", activity: { ...okActivity, name: "Secret evening ride" } })
    expect(created).toEqual([
      {
        accessToken: "access-1",
        activity: {
          name: "Secret evening ride",
          sportType: "Ride",
          startDateLocal: "2026-01-01T13:30:00",
          elapsedTime: 3600,
          distance: 20_000,
          description: "Private notes",
        },
      },
    ])
  })

  test("sends only the fields that were given", async () => {
    const { service, store, created } = setup()
    await store()

    await service.create(userId, { name: "Run", sportType: "Run", startDate: "2026-01-01T10:00:00Z", elapsedTime: 60 })

    expect(created[0]?.activity).toEqual({ name: "Run", sportType: "Run", startDateLocal: "2026-01-01T10:00:00", elapsedTime: 60 })
  })

  test("refuses a start more than 5 minutes ahead before any Strava call (AC13, D32)", async () => {
    const { service, store, created } = setup()
    await store()

    expect(await service.create(userId, { ...newActivity, startDate: "2026-01-01T12:05:01Z" })).toEqual({ kind: "invalid_input" })
    expect((await service.create(userId, { ...newActivity, startDate: "2026-01-01T12:05:00Z" })).kind).toBe("ok")

    expect(created).toHaveLength(1)
  })

  test("answers not_connected without calling Strava when there is no row (D31)", async () => {
    const { service, created } = setup()

    expect(await service.create(userId, newActivity)).toEqual({ kind: "not_connected" })

    expect(created).toEqual([])
  })

  test("uses each User's own token (AC23)", async () => {
    const { service, store, created } = setup()
    await store("user-a", "access-a")
    await store("user-b", "access-b")

    await service.create("user-b", newActivity)

    expect(created.map((call) => call.accessToken)).toEqual(["access-b"])
  })

  test("deletes the connection and answers ended when Strava answers 401 (AC17)", async () => {
    const { service, store, connections } = setup(configured, { createActivity: () => ({ kind: "unauthorized" }) })
    await store()

    expect(await service.create(userId, newActivity)).toEqual({ kind: "ended" })

    expect(await connections.findByUserId(userId)).toBeUndefined()
  })

  test("answers unavailable and never logs the activity name or description (AC15, D29)", async () => {
    const { service, store } = setup(configured, { createActivity: () => ({ kind: "unavailable", reason: "server_error", status: "500" }) })
    await store()

    expect(await service.create(userId, newActivity)).toEqual({ kind: "unavailable" })

    expect(logged(error).filter((entry) => entry["message"] === "strava_call_failed")[0]).toMatchObject({
      user_id: userId,
      call: "create_activity",
      reason: "server_error",
      status: "500",
    })
    const everything = [...info.mock.calls, ...error.mock.calls].map((call) => String(call[0])).join("\n")
    expect(everything).not.toContain("Secret evening ride")
    expect(everything).not.toContain("Private notes")
    expect(everything).not.toContain("access-1")
  })

  test("answers unavailable when Strava refuses the activity", async () => {
    const { service, store } = setup(configured, { createActivity: () => ({ kind: "rejected" }) })
    await store()

    expect(await service.create(userId, newActivity)).toEqual({ kind: "unavailable" })
  })
})
