import { describe, expect, test, vi } from "vitest"
import { DecodingError, HttpError, TransportError } from "../../../src/services/requests/errors"
import {
  fetchNotificationSettings,
  fetchNotifications,
  markNotificationsRead,
  saveNotificationSettings,
} from "../../../src/services/requests/notifications"

const stubFetch = (respond: () => Response | Promise<Response>) => {
  const fetchStub = vi.fn(async (_request: Request) => respond())
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

const rejectFetch = () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

const brokenJson = () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })

const list = {
  items: [
    {
      id: "5b1c1e4e-6f3a-4c2a-9a55-0d6f1a2b3c4d",
      type: "new_sign_in",
      deviceLabel: "Pixel 8",
      actorDeviceLabel: null,
      createdAt: "2026-12-13T14:02:00.000Z",
      read: false,
    },
  ],
  unreadCount: 1,
}

const settings = {
  newSignIn: { email: true, push: false },
  deviceLoggedOut: { email: true, push: true },
}

const pathOf = (request: Request | undefined) => new URL(request?.url ?? "").pathname

describe("fetchNotifications", () => {
  test("resolves to the list and asks GET /api/v1/users/me/notifications", async () => {
    const fetchStub = stubFetch(() => Response.json(list))

    await expect(fetchNotifications()).resolves.toEqual(list)

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("GET")
    expect(pathOf(request)).toBe("/api/v1/users/me/notifications")
    expect(request?.credentials).toBe("same-origin")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(fetchNotifications()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying the decoded code on a 401", async () => {
    stubFetch(() => Response.json({ code: "session_expired" }, { status: 401 }))

    await expect(fetchNotifications()).rejects.toMatchObject({ name: "HttpError", status: 401, code: "session_expired" })
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(fetchNotifications()).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("markNotificationsRead", () => {
  test("resolves to nothing and asks POST /api/v1/users/me/notifications/read", async () => {
    const fetchStub = stubFetch(() => new Response(null, { status: 204 }))

    await expect(markNotificationsRead()).resolves.toBeUndefined()

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(pathOf(request)).toBe("/api/v1/users/me/notifications/read")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(markNotificationsRead()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError on a 401", async () => {
    stubFetch(() => Response.json({ code: "unauthenticated" }, { status: 401 }))

    await expect(markNotificationsRead()).rejects.toBeInstanceOf(HttpError)
  })
})

describe("fetchNotificationSettings", () => {
  test("resolves to the matrix and asks GET /api/v1/users/me/notification-settings", async () => {
    const fetchStub = stubFetch(() => Response.json(settings))

    await expect(fetchNotificationSettings()).resolves.toEqual(settings)

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("GET")
    expect(pathOf(request)).toBe("/api/v1/users/me/notification-settings")
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(fetchNotificationSettings()).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError on a 401", async () => {
    stubFetch(() => Response.json({ code: "unauthenticated" }, { status: 401 }))

    await expect(fetchNotificationSettings()).rejects.toMatchObject({ status: 401, code: "unauthenticated" })
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(fetchNotificationSettings()).rejects.toBeInstanceOf(DecodingError)
  })
})

describe("saveNotificationSettings", () => {
  test("sends the full matrix with PUT /api/v1/users/me/notification-settings and resolves to the saved one", async () => {
    const fetchStub = stubFetch(() => Response.json(settings))

    await expect(saveNotificationSettings(settings)).resolves.toEqual(settings)

    const request = fetchStub.mock.calls[0]?.[0]
    expect(request?.method).toBe("PUT")
    expect(pathOf(request)).toBe("/api/v1/users/me/notification-settings")
    expect(await request?.json()).toEqual(settings)
  })

  test("throws a TransportError when the fetch rejects", async () => {
    rejectFetch()

    await expect(saveNotificationSettings(settings)).rejects.toBeInstanceOf(TransportError)
  })

  test("throws an HttpError carrying invalid_input on a 400", async () => {
    stubFetch(() => Response.json({ code: "invalid_input" }, { status: 400 }))

    await expect(saveNotificationSettings(settings)).rejects.toMatchObject({ status: 400, code: "invalid_input" })
  })

  test("throws a DecodingError when the success body is not valid JSON", async () => {
    stubFetch(brokenJson)

    await expect(saveNotificationSettings(settings)).rejects.toBeInstanceOf(DecodingError)
  })
})
