import { QueryClient } from "@tanstack/react-query"
import { describe, expect, test, vi } from "vitest"
import { openProfileEvents } from "../../../src/services/profile-events"
import { FakeEventSource, installFakeEventSource } from "../../support/fake-event-source"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import {
  changePassword,
  confirmEmailChange,
  deleteUser,
  fetchCurrentUser,
  profileQuery,
  requestEmailChange,
  resendEmailChange,
  updateProfile,
} from "../../../src/services/requests/users"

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

const stubFetch = (respond: () => Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const sentRequest = async (fetchStub: ReturnType<typeof stubFetch>) => {
  const request = fetchStub.mock.calls[0]?.[0]
  return { method: request?.method, pathname: new URL(request?.url ?? "").pathname, body: await request?.clone().json().catch(() => undefined) }
}

const accountActions = [
  {
    name: "changePassword",
    call: () => changePassword({ currentPassword: "old password", newPassword: "new password" }),
    path: "/api/v1/users/me/password",
    body: { currentPassword: "old password", newPassword: "new password" },
    success: () => new Response(null, { status: 204 }),
    result: undefined,
  },
  {
    name: "deleteUser",
    call: () => deleteUser({ currentPassword: "old password" }),
    path: "/api/v1/users/me/delete",
    body: { currentPassword: "old password" },
    success: () => new Response(null, { status: 204 }),
    result: undefined,
  },
  {
    name: "requestEmailChange",
    call: () => requestEmailChange({ newEmail: "new@example.com", currentPassword: "old password" }),
    path: "/api/v1/users/me/email",
    body: { newEmail: "new@example.com", currentPassword: "old password" },
    success: () => new Response(null, { status: 204 }),
    result: undefined,
  },
  {
    name: "confirmEmailChange",
    call: () => confirmEmailChange({ code: "482971" }),
    path: "/api/v1/users/me/email/verify",
    body: { code: "482971" },
    success: () => Response.json({ email: "new@example.com", username: "ada", fullName: null, avatarUrl: null }),
    result: { email: "new@example.com", username: "ada", fullName: null, avatarUrl: null },
  },
  {
    name: "resendEmailChange",
    call: () => resendEmailChange(),
    path: "/api/v1/users/me/email/resend",
    body: undefined,
    success: () => new Response(null, { status: 204 }),
    result: undefined,
  },
] as const

describe.each(accountActions)("$name", ({ call, path, body, success, result }) => {
  test("posts to its path with its body and resolves on success", async () => {
    const fetchStub = stubFetch(async () => success())

    await expect(call()).resolves.toEqual(result)

    expect(await sentRequest(fetchStub)).toEqual({ method: "POST", pathname: path, body })
  })

  test("throws an HttpError with the status and the decoded code on a non-2xx answer", async () => {
    stubFetch(async () => Response.json({ code: "incorrect_password" }, { status: 403 }))

    await expect(call()).rejects.toMatchObject({ name: "HttpError", status: 403, code: "incorrect_password" })
  })

  test("throws a TransportError when the fetch rejects", async () => {
    stubFetch(() => Promise.reject(new TypeError("network down")))

    await expect(call()).rejects.toBeInstanceOf(TransportError)
  })
})

describe("confirmEmailChange decoding", () => {
  test("throws a DecodingError when a 2xx body is not valid JSON", async () => {
    stubFetch(async () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } }))

    await expect(confirmEmailChange({ code: "482971" })).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("fetchCurrentUser profile", () => {
  test("resolves to the email, username, full name and avatar URL", async () => {
    const profile = { email: "ada@example.com", username: "ada", fullName: "Ada Lovelace", avatarUrl: null }
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(profile)))

    await expect(fetchCurrentUser()).resolves.toEqual(profile)
  })
})

describe("updateProfile", () => {
  const saved = { email: "ada@example.com", username: "kevin_b", fullName: null, avatarUrl: null }

  test("sends PUT /api/v1/users/me/profile with both fields and resolves to the saved profile", async () => {
    const fetchStub = vi.fn(async (_request: Request) => Response.json(saved))
    vi.stubGlobal("fetch", fetchStub)

    await expect(updateProfile({ username: "Kevin_B", fullName: null })).resolves.toEqual(saved)

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("PUT")
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/users/me/profile")
    expect(await request?.json()).toEqual({ username: "Kevin_B", fullName: null })
  })

  test("throws a TransportError when the fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

    await expect(updateProfile({ username: null, fullName: null })).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError with the username_taken code on 409", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "username_taken" }, { status: 409 })))

    await expect(updateProfile({ username: "admin", fullName: null })).rejects.toMatchObject({
      name: "HttpError",
      status: 409,
      code: "username_taken",
    })
  })

  test("throws a DecodingError when the body cannot be parsed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 200 })))

    await expect(updateProfile({ username: null, fullName: null })).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("profileQuery", () => {
  const refetchOnMount = () => {
    const option = profileQuery(new QueryClient()).refetchOnMount
    return (option as () => unknown)()
  }

  test("reloads on mount when the stream is not live and is kept in the cache", () => {
    expect(refetchOnMount()).toBe("always")
    expect(profileQuery(new QueryClient()).gcTime).toBe(Infinity)
  })

  test("does not reload on mount while the stream is live", () => {
    installFakeEventSource()
    const close = openProfileEvents({ onProfile: () => {} })
    FakeEventSource.instances[0]?.emitProfile({ email: "a@b.c", username: null, fullName: null, avatarUrl: null })

    expect(refetchOnMount()).toBe(false)

    close()
  })
})
