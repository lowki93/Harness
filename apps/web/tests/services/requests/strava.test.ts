import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import { connectStrava, disconnectStrava, fetchStravaStatus } from "../../../src/services/requests/strava"

const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const rejectFetch = () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

const brokenJson = () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })

const pathOf = (request: Request | undefined) => new URL(request?.url ?? "").pathname

describe("fetchStravaStatus", () => {
  test("resolves to the status and asks GET /api/v1/strava", async () => {
    const status = { status: "disconnected", authorizeUrl: "https://www.strava.com/oauth/authorize?client_id=1" }
    const fetchStub = stubFetch(() => Response.json(status))

    await expect(fetchStravaStatus()).resolves.toEqual(status)

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("GET")
    expect(pathOf(request)).toBe("/api/v1/strava")
    expect(request?.credentials).toBe("same-origin")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(fetchStravaStatus()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and code", async () => {
    stubFetch(() => Response.json({ code: "session_expired" }, { status: 401 }))

    await expect(fetchStravaStatus()).rejects.toMatchObject({ status: 401, code: "session_expired" })
  })

  test("throws a DecodingError when the body is not JSON", async () => {
    stubFetch(brokenJson)

    await expect(fetchStravaStatus()).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("connectStrava", () => {
  test("posts the code and scope to /api/v1/strava/connection and resolves on 204", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(connectStrava({ code: "abc", scope: "read,activity:read_all,activity:write" })).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(pathOf(request)).toBe("/api/v1/strava/connection")
    await expect(request?.json()).resolves.toEqual({ code: "abc", scope: "read,activity:read_all,activity:write" })
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(connectStrava({ code: "abc", scope: "read" })).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying strava_scope_missing on a 400", async () => {
    stubFetch(() => Response.json({ code: "strava_scope_missing" }, { status: 400 }))

    await expect(connectStrava({ code: "abc", scope: "read" })).rejects.toMatchObject({ status: 400, code: "strava_scope_missing" })
  })

  test("throws a DecodingError when an error body is not JSON", async () => {
    stubFetch(() => new Response("not json", { status: 200, headers: { "content-type": "application/json" } }))

    await expect(connectStrava({ code: "abc", scope: "read" })).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("disconnectStrava", () => {
  test("asks DELETE /api/v1/strava/connection and resolves on 204", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(disconnectStrava()).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("DELETE")
    expect(pathOf(request)).toBe("/api/v1/strava/connection")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(disconnectStrava()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError on a 500", async () => {
    stubFetch(() => Response.json({ code: "internal_error" }, { status: 500 }))

    await expect(disconnectStrava()).rejects.toBeInstanceOf(HttpError)
  })

  test("throws a DecodingError when the response is not JSON on a 200", async () => {
    stubFetch(brokenJson)

    await expect(disconnectStrava()).rejects.toBeInstanceOf(DecodingError)
  })
})
