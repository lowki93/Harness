import { describe, expect, test } from "bun:test"

import { AvatarStorageError } from "../../src/shared/avatar-storage"
import { createR2AvatarStorage } from "../../src/shared/r2-avatar-storage"
import { createFakeR2Fetch, type FakeR2Failure, type FakeR2Object } from "./fakes/fake-r2-fetch"

const config = {
  accountId: "acct123",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "super-secret-value",
  bucket: "avatars-bucket",
  publicBaseUrl: "https://media.example.com",
}
const now = new Date("2026-01-01T00:00:00Z")
const key = "avatars/user-1/0b9f3c2e.jpg"

const setup = (
  options: { objects?: Record<string, FakeR2Object>; pageSize?: number; failure?: FakeR2Failure } = {},
) => {
  const fake = createFakeR2Fetch({ bucket: config.bucket, ...options })
  const storage = createR2AvatarStorage(config, { fetch: fake.fetch, now: () => now })
  return { ...fake, storage }
}

describe("r2 avatar storage: presignUpload", () => {
  const presign = async () => {
    const { storage, calls } = setup()
    const result = await storage.presignUpload({ key, contentType: "image/jpeg", contentLength: 2048, expiresInSeconds: 300 })
    return { result, url: new URL(result.url), calls }
  }

  test("signs a PUT URL for the object on the account endpoint", async () => {
    const { url } = await presign()

    expect(url.origin).toBe("https://acct123.r2.cloudflarestorage.com")
    expect(url.pathname).toBe(`/avatars-bucket/${key}`)
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256")
    expect(url.searchParams.get("X-Amz-Credential")).toBe("AKIDEXAMPLE/20260101/auto/s3/aws4_request")
    expect(url.searchParams.get("X-Amz-Date")).toBe("20260101T000000Z")
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/)
  })

  test("expires after 300 seconds and reports the expiry", async () => {
    const { url, result } = await presign()

    expect(url.searchParams.get("X-Amz-Expires")).toBe("300")
    expect(result.expiresAt).toEqual(new Date("2026-01-01T00:05:00Z"))
  })

  test("signs the content type and the content length", async () => {
    const { url } = await presign()

    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host")
  })

  test("a different content length gives a different signature", async () => {
    const { storage } = setup()
    const sign = async (contentLength: number) =>
      new URL((await storage.presignUpload({ key, contentType: "image/jpeg", contentLength, expiresInSeconds: 300 })).url).searchParams.get(
        "X-Amz-Signature",
      )

    expect(await sign(2048)).not.toBe(await sign(4096))
  })

  test("makes no network call and never puts the secret in the URL", async () => {
    const { result, calls } = await presign()

    expect(calls).toHaveLength(0)
    expect(result.url).not.toContain(config.secretAccessKey)
  })
})

describe("r2 avatar storage: head", () => {
  test("answers the content type and length of an existing object", async () => {
    const { storage, calls } = setup({ objects: { [key]: { contentType: "image/jpeg", contentLength: 2048 } } })

    expect(await storage.head(key)).toEqual({ contentType: "image/jpeg", contentLength: 2048 })
    expect(calls[0]?.method).toBe("HEAD")
    expect(calls[0]?.url.pathname).toBe(`/avatars-bucket/${key}`)
    expect(calls[0]?.headers.get("authorization")).toContain("AWS4-HMAC-SHA256")
  })

  test("answers undefined for a missing object", async () => {
    const { storage } = setup()

    expect(await storage.head(key)).toBeUndefined()
  })

  test("answers an undefined content type when the store sends none", async () => {
    const { storage } = setup({ objects: { [key]: { contentLength: 7 } } })

    expect(await storage.head(key)).toEqual({ contentType: undefined, contentLength: 7 })
  })

  test("throws AvatarStorageError on a server error, without the key", async () => {
    const { storage } = setup({ failure: { kind: "status", status: 500 } })

    const error = await storage.head(key).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AvatarStorageError)
    expect(String(error)).not.toContain(key)
  })

  test("throws AvatarStorageError on a network failure", async () => {
    const { storage } = setup({ failure: { kind: "network" } })

    await expect(storage.head(key)).rejects.toBeInstanceOf(AvatarStorageError)
  })
})

describe("r2 avatar storage: list", () => {
  const objects = {
    "avatars/user-1/a.jpg": { contentLength: 1 },
    "avatars/user-1/b.png": { contentLength: 1 },
    "avatars/user-1/c.webp": { contentLength: 1 },
    "avatars/user-2/d.jpg": { contentLength: 1 },
  }

  test("lists only the keys under the prefix", async () => {
    const { storage, calls } = setup({ objects })

    expect(await storage.list("avatars/user-1/")).toEqual(["avatars/user-1/a.jpg", "avatars/user-1/b.png", "avatars/user-1/c.webp"])
    expect(calls[0]?.url.pathname).toBe("/avatars-bucket")
    expect(calls[0]?.url.searchParams.get("list-type")).toBe("2")
    expect(calls[0]?.url.searchParams.get("prefix")).toBe("avatars/user-1/")
  })

  test("follows the continuation token across pages", async () => {
    const { storage, calls } = setup({ objects, pageSize: 2 })

    expect(await storage.list("avatars/user-1/")).toHaveLength(3)
    expect(calls).toHaveLength(2)
    expect(calls[1]?.url.searchParams.get("continuation-token")).toBe("2")
  })

  test("answers an empty list when nothing matches", async () => {
    const { storage } = setup({ objects })

    expect(await storage.list("avatars/nobody/")).toEqual([])
  })

  test("throws AvatarStorageError on a denied request", async () => {
    const { storage } = setup({ failure: { kind: "status", status: 403 } })

    await expect(storage.list("avatars/user-1/")).rejects.toBeInstanceOf(AvatarStorageError)
  })
})

describe("r2 avatar storage: delete", () => {
  test("deletes an existing object", async () => {
    const { storage, objects, calls } = setup({ objects: { [key]: { contentLength: 1 } } })

    await storage.delete(key)

    expect(objects.has(key)).toBe(false)
    expect(calls[0]?.method).toBe("DELETE")
  })

  test("counts a missing object as deleted", async () => {
    const { storage } = setup()

    await expect(storage.delete(key)).resolves.toBeUndefined()
  })

  test("throws AvatarStorageError on a server error", async () => {
    const { storage } = setup({ failure: { kind: "status", status: 503 } })

    await expect(storage.delete(key)).rejects.toBeInstanceOf(AvatarStorageError)
  })

  test("throws AvatarStorageError on a network failure", async () => {
    const { storage } = setup({ failure: { kind: "network" } })

    await expect(storage.delete(key)).rejects.toBeInstanceOf(AvatarStorageError)
  })
})

describe("r2 avatar storage: publicUrl", () => {
  test("joins the public base URL and the key", () => {
    expect(setup().storage.publicUrl(key)).toBe(`https://media.example.com/${key}`)
  })
})
