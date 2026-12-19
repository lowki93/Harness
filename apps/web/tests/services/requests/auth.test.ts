import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import { logIn, logOut, requestPasswordReset, resendVerification, resetPassword, signUp, verify } from "../../../src/services/requests/auth"

const credentials = { email: "ada@example.com", password: "correct horse" }

const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const rejectFetch = () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

const brokenJson = () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })

const pending = { verificationToken: "token-123", email: "ada@example.com" }

describe.each([
  { name: "signUp", call: signUp, path: "/api/v1/auth/sign-up", failure: { status: 409, code: "email_taken" }, successes: [201] },
  { name: "logIn", call: logIn, path: "/api/v1/auth/log-in", failure: { status: 401, code: "unauthenticated" }, successes: [200, 202] },
])("$name", ({ call, path, failure, successes }) => {
  test("posts the credentials as JSON and tells a verification token from a session by its key", async () => {
    const fetchStub = stubFetch(() => Response.json(pending, { status: successes[successes.length - 1] ?? 201 }))

    const result = await call(credentials)

    expect(result).toEqual({ status: "verificationRequired", ...pending })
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

describe("logIn when verified", () => {
  test("resolves to the email only, never the token", async () => {
    stubFetch(() => Response.json({ token: "secret-token", email: "ada@example.com" }))

    await expect(logIn(credentials)).resolves.toEqual({ status: "signedIn", email: "ada@example.com" })
  })
})

describe("logIn when the User has passkeys", () => {
  test("is not supported by this client yet: it throws a DecodingError rather than treating the answer as a session", async () => {
    stubFetch(() => Response.json({ secondFactorToken: "step-token" }, { status: 202 }))

    await expect(logIn(credentials)).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("verify", () => {
  const input = { verificationToken: "token-123", code: "482971" }

  test("posts the token and the code and resolves to the email only, never the session token", async () => {
    const fetchStub = stubFetch(() => Response.json({ token: "secret-token", email: "ada@example.com" }))

    await expect(verify(input)).resolves.toEqual({ email: "ada@example.com" })

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/auth/verify")
    expect(await request?.json()).toEqual(input)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(verify(input)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and the decoded code", async () => {
    stubFetch(() => Response.json({ code: "incorrect_code" }, { status: 400 }))

    await expect(verify(input)).rejects.toMatchObject({ name: "HttpError", status: 400, code: "incorrect_code" })
  })

  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(verify(input)).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("resendVerification", () => {
  const input = { verificationToken: "token-123" }

  test("resolves on a 204 and posts the token to /api/v1/auth/verification/resend", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(resendVerification(input)).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/auth/verification/resend")
    expect(await request?.json()).toEqual(input)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(resendVerification(input)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and the decoded code", async () => {
    stubFetch(() => Response.json({ code: "unauthenticated" }, { status: 401 }))

    await expect(resendVerification(input)).rejects.toMatchObject({ name: "HttpError", status: 401, code: "unauthenticated" })
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(resendVerification(input)).rejects.toBeInstanceOf(DecodingError)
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

describe("requestPasswordReset", () => {
  const input = { email: "ada@example.com" }

  test("posts the email to /api/v1/auth/password-reset and resolves to the reset token", async () => {
    const fetchStub = stubFetch(() => Response.json({ resetToken: "reset-123" }, { status: 202 }))

    await expect(requestPasswordReset(input)).resolves.toEqual({ resetToken: "reset-123" })

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/auth/password-reset")
    expect(await request?.json()).toEqual(input)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(requestPasswordReset(input)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and the decoded code", async () => {
    stubFetch(() => Response.json({ code: "too_many_attempts" }, { status: 429 }))

    await expect(requestPasswordReset(input)).rejects.toMatchObject({ name: "HttpError", status: 429, code: "too_many_attempts" })
  })

  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    stubFetch(() => new Response("not json", { status: 202, headers: { "content-type": "application/json" } }))

    await expect(requestPasswordReset(input)).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("resetPassword", () => {
  const input = { resetToken: "reset-123", code: "482971", newPassword: "correct horse" }

  test("posts the token, the code and the new password and resolves to the email only, never the session token", async () => {
    const fetchStub = stubFetch(() => Response.json({ token: "secret-token", email: "ada@example.com" }))

    await expect(resetPassword(input)).resolves.toEqual({ email: "ada@example.com" })

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/auth/password-reset/confirm")
    expect(await request?.json()).toEqual(input)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(resetPassword(input)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the status and the decoded code", async () => {
    stubFetch(() => Response.json({ code: "incorrect_code" }, { status: 400 }))

    await expect(resetPassword(input)).rejects.toMatchObject({ name: "HttpError", status: 400, code: "incorrect_code" })
  })

  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(resetPassword(input)).rejects.toBeInstanceOf(DecodingError)
  })
})
