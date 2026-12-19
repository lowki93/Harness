import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError, unwrapOrNoContent } from "../../../src/services/requests/errors"
import { fetchHealth } from "../../../src/services/requests/health"

describe("request errors", () => {
  test("returns the parsed body on a 2xx response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "ok", database: "ok" })))

    await expect(fetchHealth()).resolves.toEqual({ status: "ok", database: "ok" })
  })

  test("throws an HttpError carrying the status on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ status: "degraded", database: "unreachable" }, { status: 503 })),
    )

    await expect(fetchHealth()).rejects.toMatchObject({ name: "HttpError", status: 503 })
    await expect(fetchHealth()).rejects.toBeInstanceOf(HttpError)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

    await expect(fetchHealth()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })),
    )

    await expect(fetchHealth()).rejects.toBeInstanceOf(DecodingError)
  })

  test("decodes the internal_error code of a 500 response into HttpError.code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "internal_error" }, { status: 500 })))

    await expect(fetchHealth()).rejects.toMatchObject({ status: 500, code: "internal_error" })
  })

  test("leaves the HttpError code undefined when the error body has no code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "degraded" }, { status: 503 })))

    await expect(fetchHealth()).rejects.toMatchObject({ status: 503, code: undefined })
  })

  test.each(["incorrect_code", "code_expired", "username_taken", "avatar_not_uploaded", "storage_unavailable"] as const)("decodes the %s code into HttpError.code", async (code) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code }, { status: 400 })))

    await expect(fetchHealth()).rejects.toMatchObject({ status: 400, code })
  })
})

describe("unwrapOrNoContent", () => {
  test("resolves to undefined on a 204 with no body", async () => {
    await expect(unwrapOrNoContent(Promise.resolve({ response: new Response(null, { status: 204 }) }))).resolves.toBeUndefined()
  })

  test("resolves to the data on a 200 with a body", async () => {
    await expect(unwrapOrNoContent(Promise.resolve({ data: { email: "ada@example.com" }, response: new Response(null, { status: 200 }) }))).resolves.toEqual({
      email: "ada@example.com",
    })
  })

  test("throws a DecodingError on a non-204 success with an empty body", async () => {
    await expect(unwrapOrNoContent(Promise.resolve({ response: new Response(null, { status: 200 }) }))).rejects.toBeInstanceOf(DecodingError)
  })

  test("throws an HttpError on a non-2xx response", async () => {
    await expect(unwrapOrNoContent(Promise.resolve({ error: { code: "incorrect_code" }, response: new Response(null, { status: 400 }) }))).rejects.toMatchObject({
      status: 400,
      code: "incorrect_code",
    })
  })
})
