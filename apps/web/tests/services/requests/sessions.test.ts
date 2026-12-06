import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import { fetchSessions, logOutOtherSessions, logOutSession } from "../../../src/services/requests/sessions"

const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const rejectFetch = () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

const brokenJson = () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })

const sessionId = "5b1c1e4e-6f3a-4c2a-9a55-0d6f1a2b3c4d"
const body = {
  sessions: [{ id: sessionId, label: null, signedInAt: "2026-12-06T08:00:00.000Z", lastActiveAt: "2026-12-06T09:00:00.000Z", current: true }],
}

describe("fetchSessions", () => {
  test("resolves to the sessions and asks GET /api/v1/users/me/sessions", async () => {
    const fetchStub = stubFetch(() => Response.json(body))

    await expect(fetchSessions()).resolves.toEqual(body.sessions)

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("GET")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/users/me/sessions")
    expect(request?.credentials).toBe("same-origin")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(fetchSessions()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the decoded code on a 401", async () => {
    stubFetch(() => Response.json({ code: "session_expired" }, { status: 401 }))

    await expect(fetchSessions()).rejects.toMatchObject({ name: "HttpError", status: 401, code: "session_expired" })
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(fetchSessions()).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("logOutSession", () => {
  test("resolves on a 204 and posts to the session's log-out route", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(logOutSession(sessionId)).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe(`/api/v1/users/me/sessions/${sessionId}/log-out`)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(logOutSession(sessionId)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError with the status on a 500", async () => {
    stubFetch(() => Response.json({ code: "internal_error" }, { status: 500 }))

    await expect(logOutSession(sessionId)).rejects.toMatchObject({ name: "HttpError", status: 500, code: "internal_error" })
  })

  test("throws a DecodingError when the error body is not valid JSON on success", async () => {
    stubFetch(brokenJson)

    await expect(logOutSession(sessionId)).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("logOutOtherSessions", () => {
  test("resolves on a 204 and posts to /api/v1/users/me/sessions/log-out-others", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(logOutOtherSessions()).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/users/me/sessions/log-out-others")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(logOutOtherSessions()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the decoded code on a 401", async () => {
    stubFetch(() => Response.json({ code: "unauthenticated" }, { status: 401 }))

    await expect(logOutOtherSessions()).rejects.toBeInstanceOf(HttpError)
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(logOutOtherSessions()).rejects.toBeInstanceOf(DecodingError)
  })
})
