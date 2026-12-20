import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import { addPasskey, fetchPasskeys, removePasskey, requestRegistrationOptions } from "../../../src/services/requests/passkeys"

const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const rejectFetch = () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

const brokenJson = () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })

const passkeyId = "5b1c1e4e-6f3a-4c2a-9a55-0d6f1a2b3c4d"
const item = { id: passkeyId, name: "Chrome on macOS", createdAt: "2026-12-06T08:00:00.000Z", lastUsedAt: null }
const options = { challenge: "Y2hhbGxlbmdl", rp: { name: "Harness", id: "example.com" }, user: { id: "dXNlcg", name: "ada@example.com", displayName: "ada@example.com" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] }
const registration = { id: "credential-2", rawId: "AQID", type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: "Bgc", attestationObject: "Cgs" } } as const

const sentBody = async (fetchStub: ReturnType<typeof stubFetch>) => (await fetchStub.mock.calls[0]?.[0].clone().json()) as unknown
const pathOf = (fetchStub: ReturnType<typeof stubFetch>) => new URL(fetchStub.mock.calls[0]?.[0].url ?? "").pathname

describe("fetchPasskeys", () => {
  test("resolves to the list and the limit and asks GET /api/v1/users/me/passkeys", async () => {
    const fetchStub = stubFetch(() => Response.json({ passkeys: [item], limit: 10 }))

    await expect(fetchPasskeys()).resolves.toEqual({ passkeys: [item], limit: 10 })

    expect(fetchStub.mock.calls[0]?.[0].method).toBe("GET")
    expect(pathOf(fetchStub)).toBe("/api/v1/users/me/passkeys")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(fetchPasskeys()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the code on a 401", async () => {
    stubFetch(() => Response.json({ code: "session_expired" }, { status: 401 }))

    await expect(fetchPasskeys()).rejects.toMatchObject({ name: "HttpError", status: 401, code: "session_expired" })
  })

  test("throws a DecodingError when the body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(fetchPasskeys()).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("requestRegistrationOptions", () => {
  test("posts the current password and resolves to the options", async () => {
    const fetchStub = stubFetch(() => Response.json(options))

    await expect(requestRegistrationOptions("hunter22")).resolves.toEqual(options)

    expect(fetchStub.mock.calls[0]?.[0].method).toBe("POST")
    expect(pathOf(fetchStub)).toBe("/api/v1/users/me/passkeys/registration-options")
    expect(await sentBody(fetchStub)).toEqual({ currentPassword: "hunter22" })
  })

  test("throws an HttpError carrying incorrect_password on a 403", async () => {
    stubFetch(() => Response.json({ code: "incorrect_password" }, { status: 403 }))

    await expect(requestRegistrationOptions("nope")).rejects.toMatchObject({ status: 403, code: "incorrect_password" })
  })

  test("throws an HttpError carrying too_many_attempts on a 429", async () => {
    stubFetch(() => Response.json({ code: "too_many_attempts" }, { status: 429 }))

    await expect(requestRegistrationOptions("nope")).rejects.toMatchObject({ status: 429, code: "too_many_attempts" })
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(requestRegistrationOptions("x")).rejects.toBeInstanceOf(TransportError)
  })

  test("throws a DecodingError when the body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(requestRegistrationOptions("x")).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("addPasskey", () => {
  test("posts the name and the registration response and resolves to the new passkey", async () => {
    const fetchStub = stubFetch(() => Response.json(item, { status: 201 }))

    await expect(addPasskey({ name: "Chrome on macOS", response: registration })).resolves.toEqual(item)

    expect(fetchStub.mock.calls[0]?.[0].method).toBe("POST")
    expect(pathOf(fetchStub)).toBe("/api/v1/users/me/passkeys")
    expect(await sentBody(fetchStub)).toEqual({ name: "Chrome on macOS", response: registration })
  })

  test("throws an HttpError carrying passkey_rejected on a 400", async () => {
    stubFetch(() => Response.json({ code: "passkey_rejected" }, { status: 400 }))

    await expect(addPasskey({ name: "x", response: registration })).rejects.toMatchObject({ status: 400, code: "passkey_rejected" })
  })

  test("throws an HttpError carrying passkey_limit_reached on a 409", async () => {
    stubFetch(() => Response.json({ code: "passkey_limit_reached" }, { status: 409 }))

    await expect(addPasskey({ name: "x", response: registration })).rejects.toMatchObject({ status: 409, code: "passkey_limit_reached" })
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(addPasskey({ name: "x", response: registration })).rejects.toBeInstanceOf(TransportError)
  })

  test("throws a DecodingError when the body is not valid JSON", async () => {
    stubFetch(() => new Response("not json", { status: 201, headers: { "content-type": "application/json" } }))

    await expect(addPasskey({ name: "x", response: registration })).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("removePasskey", () => {
  test("resolves on a 204 and deletes the passkey with the current password", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(removePasskey({ id: passkeyId, currentPassword: "hunter22" })).resolves.toBeUndefined()

    expect(fetchStub.mock.calls[0]?.[0].method).toBe("DELETE")
    expect(pathOf(fetchStub)).toBe(`/api/v1/users/me/passkeys/${passkeyId}`)
    expect(await sentBody(fetchStub)).toEqual({ currentPassword: "hunter22" })
  })

  test("throws an HttpError carrying incorrect_password on a 403", async () => {
    stubFetch(() => Response.json({ code: "incorrect_password" }, { status: 403 }))

    await expect(removePasskey({ id: passkeyId, currentPassword: "nope" })).rejects.toMatchObject({ status: 403, code: "incorrect_password" })
  })

  test("throws an HttpError with the status when the code is unknown", async () => {
    stubFetch(() => new Response("boom", { status: 500 }))

    await expect(removePasskey({ id: passkeyId, currentPassword: "x" })).rejects.toBeInstanceOf(HttpError)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(removePasskey({ id: passkeyId, currentPassword: "x" })).rejects.toBeInstanceOf(TransportError)
  })
})
