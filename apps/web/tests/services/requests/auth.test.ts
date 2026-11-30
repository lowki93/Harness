import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import { logIn, logOut, signUp } from "../../../src/services/requests/auth"

const credentials = { email: "ada@example.com", password: "correct horse" }

const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const rejectFetch = () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

const brokenJson = () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })

describe.each([
  { name: "signUp", call: signUp, path: "/api/v1/auth/sign-up", status: 201, failure: { status: 409, code: "email_taken" } },
  { name: "logIn", call: logIn, path: "/api/v1/auth/log-in", status: 200, failure: { status: 401, code: "unauthenticated" } },
])("$name", ({ call, path, status, failure }) => {
  test("posts the credentials as JSON and resolves to the email only, never the token", async () => {
    const fetchStub = stubFetch(() => Response.json({ token: "secret-token", email: "ada@example.com" }, { status }))

    const result = await call(credentials)

    expect(result).toEqual({ email: "ada@example.com" })
    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe(path)
    expect(await request?.json()).toEqual(credentials)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(call(credentials)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and the decoded code", async () => {
    stubFetch(() => Response.json({ code: failure.code }, { status: failure.status }))

    const error = await call(credentials).catch((cause: unknown) => cause)

    expect(error).toBeInstanceOf(HttpError)
    expect(error).toMatchObject(failure)
  })

  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(call(credentials)).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("logOut", () => {
  test("resolves on a 204 with no body and posts to /api/v1/auth/log-out", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(logOut()).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/auth/log-out")
    expect(request?.credentials).toBe("same-origin")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(logOut()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the decoded code on a 401", async () => {
    stubFetch(() => Response.json({ code: "unauthenticated" }, { status: 401 }))

    await expect(logOut()).rejects.toMatchObject({ name: "HttpError", status: 401, code: "unauthenticated" })
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(logOut()).rejects.toBeInstanceOf(DecodingError)
  })
})
