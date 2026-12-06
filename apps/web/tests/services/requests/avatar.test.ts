import { describe, expect, test, vi } from "vitest"
import { removeAvatar, uploadAvatar } from "../../../src/services/requests/avatar"
import { HttpError, TransportError } from "../../../src/services/requests/errors"

const presigned = "https://bucket.r2.example.com/avatars/u1/abc.png?X-Amz-Signature=sig"
const profile = { email: "ada@example.com", username: null, fullName: null, avatarUrl: "https://cdn.example.com/avatars/u1/abc.png" }
const photo = new File(["png-bytes"], "me.png", { type: "image/png" })
const upload = { contentType: "image/png", contentLength: photo.size } as const

const urlOf = (input: RequestInfo | URL) => (input instanceof Request ? input.url : String(input))

// A stateful stub for the API routes and the presigned storage host.
const stubFetch = (overrides: { readonly presign?: Response; readonly put?: Response | Error; readonly confirm?: Response } = {}) => {
  const fetch = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(urlOf(input))
    if (url.pathname === "/api/v1/users/me/avatar/upload") {
      return overrides.presign ?? Response.json({ uploadUrl: presigned, key: "avatars/u1/abc.png", expiresAt: "2026-12-06T10:05:00Z" })
    }
    if (url.host === "bucket.r2.example.com") {
      if (overrides.put instanceof Error) throw overrides.put
      return overrides.put ?? new Response(null, { status: 200 })
    }
    if (url.pathname === "/api/v1/users/me/avatar") return overrides.confirm ?? Response.json(profile)
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

describe("uploadAvatar", () => {
  test("presigns, puts the bytes to the presigned URL, then confirms the key, resolving to the profile", async () => {
    const fetch = stubFetch()

    await expect(uploadAvatar(photo, upload)).resolves.toEqual(profile)

    const [presign, put, confirm] = fetch.mock.calls
    expect(presign?.[0]).toBeInstanceOf(Request)
    expect(await (presign?.[0] as Request).json()).toEqual({ contentType: "image/png", contentLength: photo.size })
    expect(put?.[0]).toBe(presigned)
    expect(put?.[1]?.method).toBe("PUT")
    expect(put?.[1]?.body).toBe(photo)
    expect((confirm?.[0] as Request).method).toBe("PUT")
    expect(await (confirm?.[0] as Request).json()).toEqual({ key: "avatars/u1/abc.png" })
  })

  test("sends the exact Content-Type to storage and never credentials", async () => {
    const fetch = stubFetch()

    await uploadAvatar(photo, upload)

    const init = fetch.mock.calls[1]?.[1]
    expect(new Headers(init?.headers).get("Content-Type")).toBe("image/png")
    expect(new Headers(init?.headers).has("Authorization")).toBe(false)
    expect(init?.credentials).toBe("omit")
  })

  test("does not put or confirm when the presign answers 429, throwing too_many_attempts", async () => {
    const fetch = stubFetch({ presign: Response.json({ code: "too_many_attempts" }, { status: 429 }) })

    await expect(uploadAvatar(photo, upload)).rejects.toMatchObject({ status: 429, code: "too_many_attempts" })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test("throws a TransportError and does not confirm when the storage put cannot reach the network", async () => {
    const fetch = stubFetch({ put: new TypeError("offline") })

    await expect(uploadAvatar(photo, upload)).rejects.toBeInstanceOf(TransportError)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  test("throws an HttpError with the status and does not confirm when storage rejects the put", async () => {
    const fetch = stubFetch({ put: new Response("<Error/>", { status: 403 }) })

    const error = await uploadAvatar(photo, upload).catch((cause: unknown) => cause)

    expect(error).toBeInstanceOf(HttpError)
    expect(error).toMatchObject({ status: 403, code: undefined })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  test("throws the confirm error code when the photo is not found in storage", async () => {
    stubFetch({ confirm: Response.json({ code: "avatar_not_uploaded" }, { status: 400 }) })

    await expect(uploadAvatar(photo, upload)).rejects.toMatchObject({ status: 400, code: "avatar_not_uploaded" })
  })
})

describe("removeAvatar", () => {
  test("sends DELETE /api/v1/users/me/avatar and resolves on 204", async () => {
    const fetch = vi.fn(async (_request: Request) => new Response(null, { status: 204 }))
    vi.stubGlobal("fetch", fetch)

    await expect(removeAvatar()).resolves.toBeUndefined()

    expect(fetch.mock.calls[0]?.[0].method).toBe("DELETE")
    expect(new URL(fetch.mock.calls[0]?.[0].url ?? "").pathname).toBe("/api/v1/users/me/avatar")
  })

  test("throws an HttpError on a 503", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "storage_unavailable" }, { status: 503 })))

    await expect(removeAvatar()).rejects.toMatchObject({ status: 503, code: "storage_unavailable" })
  })
})
