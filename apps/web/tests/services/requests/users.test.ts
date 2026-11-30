import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import { fetchCurrentUser } from "../../../src/services/requests/users"

describe("fetchCurrentUser", () => {
  test("resolves to the signed-in email and asks GET /api/v1/users/me", async () => {
    const fetchStub = vi.fn(async (_request: Request) => Response.json({ email: "ada@example.com" }))
    vi.stubGlobal("fetch", fetchStub)

    await expect(fetchCurrentUser()).resolves.toEqual({ email: "ada@example.com" })

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("GET")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/users/me")
    expect(request?.credentials).toBe("same-origin")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

    await expect(fetchCurrentUser()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and the decoded code on a 401", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "session_expired" }, { status: 401 })))

    await expect(fetchCurrentUser()).rejects.toMatchObject({ name: "HttpError", status: 401, code: "session_expired" })
  })

  test("leaves the code undefined when the error body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Bad gateway", { status: 502 })))

    const error = await fetchCurrentUser().catch((cause: unknown) => cause)

    expect(error).toBeInstanceOf(HttpError)
    expect(error).toMatchObject({ status: 502, code: undefined })
  })

  test("leaves the code undefined when the body carries an unknown code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "teapot" }, { status: 401 })))

    await expect(fetchCurrentUser()).rejects.toMatchObject({ status: 401, code: undefined })
  })

  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })),
    )

    await expect(fetchCurrentUser()).rejects.toBeInstanceOf(DecodingError)
  })
})
