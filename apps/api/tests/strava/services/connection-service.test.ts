import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import type { StravaConfig } from "../../../src/shared/config"
import { createTokenCipher } from "../../../src/shared/token-cipher"
import { createConnectionService } from "../../../src/strava/services/connection-service"
import type { StravaConnectionRepository } from "../../../src/strava/repositories/strava-connection-repository"
import { createInMemoryStravaConnectionRepository } from "../fakes/in-memory-strava-connection-repository"
import { createFakeStravaClient, okExchange } from "../fakes/fake-strava-client"

const tokenKey = Buffer.alloc(32, 7).toString("base64")
const configured: StravaConfig = { mode: "strava", clientId: "12345", clientSecret: "client-secret", tokenKey }
const disabled: StravaConfig = { mode: "disabled", missing: ["STRAVA_CLIENT_ID"] }
const cipher = createTokenCipher(tokenKey)
const start = new Date("2026-01-01T00:00:00Z")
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

const loggedMessages = () => info.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)

const setup = (
  config: StravaConfig = configured,
  answers: Parameters<typeof createFakeStravaClient>[0] = {},
  intercept: (repository: StravaConnectionRepository) => StravaConnectionRepository = (repository) => repository,
) => {
  const memory = createInMemoryStravaConnectionRepository(() => {})
  const connections = intercept(memory)
  const fake = createFakeStravaClient(answers)
  const background: Promise<unknown>[] = []
  let current = start
  const service = createConnectionService({
    config,
    connections,
    appBaseUrl: "https://harness.example.com",
    strava: fake.client,
    now: () => current,
    background: (task) => void background.push(task),
  })
  const store = async (overrides: { accessToken?: string; refreshToken?: string; expiresAt?: Date } = {}) =>
    connections.upsert({
      userId,
      athleteId: "9001",
      accessToken: await cipher.seal(overrides.accessToken ?? "access-1", userId),
      refreshToken: await cipher.seal(overrides.refreshToken ?? "refresh-1", userId),
      expiresAt: overrides.expiresAt ?? new Date("2026-01-01T06:00:00Z"),
      scope: both,
      now: start,
    })
  return { service, connections, ...fake, background, store, settle: () => Promise.all(background) }
}

describe("connect", () => {
  test("stores both tokens encrypted and logs strava_connected with the user id only (AC5)", async () => {
    const { service, connections, exchanged } = setup()

    expect(await service.connect(userId, { code: "the-code", scope: both })).toBe("connected")

    expect(exchanged).toEqual(["the-code"])
    const row = await connections.findByUserId(userId)
    expect(row?.athleteId).toBe("9001")
    expect(row?.scope).toBe(both)
    expect(row?.expiresAt).toEqual(okExchange.expiresAt)
    expect(row?.accessToken).not.toContain("access-from-exchange")
    expect(row?.refreshToken).not.toContain("refresh-from-exchange")
    expect(await cipher.open(row?.accessToken ?? "", userId)).toBe("access-from-exchange")
    expect(await cipher.open(row?.refreshToken ?? "", userId)).toBe("refresh-from-exchange")
    const events = loggedMessages().filter((entry) => entry["message"] === "strava_connected")
    expect(events).toHaveLength(1)
    expect(events[0]?.["user_id"]).toBe(userId)
    expect(JSON.stringify(events[0])).not.toContain("access-from-exchange")
  })

  test.each([[""], ["activity:read_all"], ["activity:write"], ["read,activity:read"]])(
    "rejects the scope %p without calling Strava or storing anything (AC7)",
    async (scope) => {
      const { service, connections, exchanged } = setup()

      expect(await service.connect(userId, { code: "c", scope })).toBe("scope_missing")

      expect(exchanged).toEqual([])
      expect(await connections.findByUserId(userId)).toBeUndefined()
    },
  )

  test("accepts extra scopes next to the two required", async () => {
    const { service } = setup()

    expect(await service.connect(userId, { code: "c", scope: "read,activity:write,activity:read_all" })).toBe("connected")
  })

  test("answers invalid_code when Strava rejects the code, storing nothing (AC15)", async () => {
    const { service, connections } = setup(configured, { exchangeCode: () => ({ kind: "rejected" }) })

    expect(await service.connect(userId, { code: "bad", scope: both })).toBe("invalid_code")

    expect(await connections.findByUserId(userId)).toBeUndefined()
  })

  test("treats a 401 on the exchange as a rejected code", async () => {
    const { service } = setup(configured, { exchangeCode: () => ({ kind: "unauthorized" }) })

    expect(await service.connect(userId, { code: "bad", scope: both })).toBe("invalid_code")
  })

  test("answers unavailable when Strava does not answer, storing nothing (AC15)", async () => {
    const { service, connections } = setup(configured, {
      exchangeCode: () => ({ kind: "unavailable", reason: "timeout", status: "none" }),
    })

    expect(await service.connect(userId, { code: "c", scope: both })).toBe("unavailable")

    expect(await connections.findByUserId(userId)).toBeUndefined()
  })

  test("answers unavailable and calls nothing when Strava is not configured (AC2)", async () => {
    const { service, exchanged } = setup(disabled)

    expect(await service.connect(userId, { code: "c", scope: both })).toBe("unavailable")

    expect(exchanged).toEqual([])
  })
})

describe("disconnect", () => {
  test("deletes the row first, then revokes the access token in the background (AC18)", async () => {
    let rowAtRevoke: unknown = "revoke not called"
    const context = setup(configured, {
      revoke: () => {
        void context.connections.findByUserId(userId).then((row) => (rowAtRevoke = row))
        return { kind: "ok", data: null }
      },
    })
    await context.store()

    expect(await context.service.disconnect(userId)).toBe("disconnected")
    await context.settle()

    expect(rowAtRevoke).toBeUndefined()
    expect(context.revoked).toEqual(["access-1"])
    const events = loggedMessages().filter((entry) => entry["message"] === "strava_disconnected")
    expect(events).toHaveLength(1)
    expect(events[0]?.["user_id"]).toBe(userId)
  })

  test("keeps the user disconnected and logs when the revoke fails (AC18)", async () => {
    const { service, connections, store, settle } = setup(configured, {
      revoke: () => ({ kind: "unavailable", reason: "server_error", status: "503" }),
    })
    await store()

    expect(await service.disconnect(userId)).toBe("disconnected")
    await settle()

    expect(await connections.findByUserId(userId)).toBeUndefined()
    const failures = [...info.mock.calls, ...error.mock.calls]
      .map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)
      .filter((entry) => entry["message"] === "strava_revoke_failed")
    expect(failures).toHaveLength(1)
    expect(failures[0]?.["user_id"]).toBe(userId)
    expect(JSON.stringify(failures[0])).not.toContain("access-1")
  })

  test("is idempotent: no row answers disconnected without a revoke", async () => {
    const { service, revoked, settle } = setup()

    expect(await service.disconnect(userId)).toBe("disconnected")
    await settle()

    expect(revoked).toEqual([])
  })

  test("answers unavailable when Strava is not configured (AC2)", async () => {
    expect(await setup(disabled).service.disconnect(userId)).toBe("unavailable")
  })
})

describe("accessToken", () => {
  test("answers not_connected without a row", async () => {
    expect(await setup().service.accessToken(userId)).toEqual({ kind: "not_connected" })
  })

  test("answers unavailable when Strava is not configured", async () => {
    expect(await setup(disabled).service.accessToken(userId)).toEqual({ kind: "unavailable" })
  })

  test("returns the stored access token while it has 5 minutes or more left", async () => {
    const { service, store, refreshed } = setup()
    await store({ expiresAt: new Date(start.getTime() + 5 * 60_000) })

    expect(await service.accessToken(userId)).toEqual({ kind: "ok", accessToken: "access-1" })
    expect(refreshed).toEqual([])
  })

  test("refreshes under 5 minutes left and stores the rotated pair encrypted (D27)", async () => {
    const newExpiry = new Date("2026-01-01T06:00:00Z")
    const { service, store, connections, refreshed } = setup(configured, {
      refresh: () => ({ kind: "ok", data: { accessToken: "access-2", refreshToken: "refresh-2", expiresAt: newExpiry } }),
    })
    await store({ expiresAt: new Date(start.getTime() + 5 * 60_000 - 1) })

    expect(await service.accessToken(userId)).toEqual({ kind: "ok", accessToken: "access-2" })

    expect(refreshed).toEqual(["refresh-1"])
    const row = await connections.findByUserId(userId)
    expect(await cipher.open(row?.accessToken ?? "", userId)).toBe("access-2")
    expect(await cipher.open(row?.refreshToken ?? "", userId)).toBe("refresh-2")
    expect(row?.expiresAt).toEqual(newExpiry)
    expect(row?.athleteId).toBe("9001")
    expect(row?.scope).toBe(both)
  })

  test("uses the newer token when a concurrent request already rotated it (D27)", async () => {
    let reads = 0
    const { service, store, refreshed, connections } = setup(configured, { refresh: () => ({ kind: "rejected" }) }, (repository) => ({
      ...repository,
      findByUserId: async (id) => {
        reads += 1
        // The concurrent request lands between our refresh attempt and the re-read.
        if (reads === 2) {
          await repository.upsert({
            userId,
            athleteId: "9001",
            accessToken: await cipher.seal("access-newer", userId),
            refreshToken: await cipher.seal("refresh-newer", userId),
            expiresAt: new Date("2026-01-01T06:00:00Z"),
            scope: both,
            now: start,
          })
        }
        return repository.findByUserId(id)
      },
    }))
    await store({ expiresAt: new Date(start.getTime() + 60_000) })

    expect(await service.accessToken(userId)).toEqual({ kind: "ok", accessToken: "access-newer" })

    expect(refreshed).toEqual(["refresh-1"])
    expect(reads).toBe(2)
    expect(await connections.findByUserId(userId)).toBeDefined()
  })

  test("deletes the connection and logs strava_connection_ended when the refresh stays rejected (AC17)", async () => {
    const { service, store, connections } = setup(configured, { refresh: () => ({ kind: "rejected" }) })
    await store({ expiresAt: new Date(start.getTime() + 60_000) })

    expect(await service.accessToken(userId)).toEqual({ kind: "ended" })

    expect(await connections.findByUserId(userId)).toBeUndefined()
    const events = loggedMessages().filter((entry) => entry["message"] === "strava_connection_ended")
    expect(events).toHaveLength(1)
    expect(events[0]?.["user_id"]).toBe(userId)
  })

  test("keeps the connection when the refresh is unavailable", async () => {
    const { service, store, connections } = setup(configured, {
      refresh: () => ({ kind: "unavailable", reason: "timeout", status: "none" }),
    })
    await store({ expiresAt: new Date(start.getTime() + 60_000) })

    expect(await service.accessToken(userId)).toEqual({ kind: "unavailable" })

    expect(await connections.findByUserId(userId)).toBeDefined()
  })
})
