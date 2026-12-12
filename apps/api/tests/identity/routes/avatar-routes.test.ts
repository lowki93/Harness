import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { AvatarUploadResponse } from "../../../src/identity/routes/avatar-routes"
import { CurrentUserResponse } from "../../../src/identity/routes/user-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createInMemoryAvatarStorage } from "../../shared/fakes/in-memory-avatar-storage"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../services/support"

const setup = (options: { storage?: boolean } = {}) => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const avatars = createInMemoryAvatarStorage({ now: () => current })
  const tasks: Promise<unknown>[] = []
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    ...(options.storage === false ? {} : { avatarStorage: avatars.storage }),
    background: (task) => void tasks.push(task),
  })
  const signUp = async () => {
    const { token } = await signUpVerified(app, recording, "ada@example.com")
    const user = await repositories.userRepository.findByEmail("ada@example.com")
    return { token, userId: user?.id ?? "" }
  }
  return {
    app,
    avatars,
    repositories,
    signUp,
    settle: async () => void (await Promise.all(tasks)),
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

type Context = ReturnType<typeof setup>

const headers = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" })

const requestUpload = (context: Context, token: string, body: unknown) =>
  context.app.request("/v1/users/me/avatar/upload", { method: "POST", headers: headers(token), body: JSON.stringify(body) })

const confirm = (context: Context, token: string, body: unknown) =>
  context.app.request("/v1/users/me/avatar", { method: "PUT", headers: headers(token), body: JSON.stringify(body) })

const remove = (context: Context, token: string) =>
  context.app.request("/v1/users/me/avatar", { method: "DELETE", headers: { authorization: `Bearer ${token}` } })

const me = (context: Context, token: string) =>
  context.app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

let info: Mock<typeof console.info>
beforeEach(() => {
  info = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  info.mockRestore()
})

const upload = { contentType: "image/jpeg", contentLength: 1000 }

describe("POST /v1/users/me/avatar/upload", () => {
  test("returns 200 with a presigned URL, a key under the user's prefix and a 5 minute expiry", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()

    const response = await requestUpload(context, token, upload)

    expect(response.status).toBe(200)
    const body = AvatarUploadResponse.parse(await response.json())
    expect(body.key).toMatch(new RegExp(`^avatars/${userId}/[0-9a-f-]{36}\\.jpg$`))
    expect(body.expiresAt).toBe("2026-01-01T00:05:00.000Z")
    expect(body.uploadUrl).toContain(body.key)
  })

  test.each([
    ["an unsupported type", { contentType: "image/gif", contentLength: 1000 }],
    ["a size over 5 MB", { contentType: "image/png", contentLength: 5 * 1024 * 1024 + 1 }],
    ["a zero size", { contentType: "image/png", contentLength: 0 }],
    ["a missing field", { contentType: "image/png" }],
  ])("returns 400 invalid_input for %s", async (_name, body) => {
    const context = setup()
    const { token } = await context.signUp()

    const response = await requestUpload(context, token, body)

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
  })

  test("returns 429 too_many_attempts on the 11th request within an hour", async () => {
    const context = setup()
    const { token } = await context.signUp()
    for (let index = 0; index < 10; index++) expect((await requestUpload(context, token, upload)).status).toBe(200)

    const response = await requestUpload(context, token, upload)

    expect(response.status).toBe(429)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "too_many_attempts" })
  })

  test("returns 503 storage_unavailable without storage", async () => {
    const context = setup({ storage: false })
    const { token } = await context.signUp()

    const response = await requestUpload(context, token, upload)

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "storage_unavailable" })
  })

  test("returns 401 without a session", async () => {
    const context = setup()

    const response = await context.app.request("/v1/users/me/avatar/upload", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(upload),
    })

    expect(response.status).toBe(401)
  })
})

describe("PUT /v1/users/me/avatar", () => {
  test("returns 401 without a session", async () => {
    const context = setup()

    const response = await context.app.request("/v1/users/me/avatar", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "avatars/someone/11111111-1111-1111-1111-111111111111.jpg" }),
    })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
  })

  test("returns 200 with the profile and the public avatar URL, and GET /me shows it", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()
    const key = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    context.avatars.put(key)

    const response = await confirm(context, token, { key })

    expect(response.status).toBe(200)
    const expected = { email: "ada@example.com", username: null, fullName: null, avatarUrl: `https://media.test/${key}` }
    expect(CurrentUserResponse.parse(await response.json())).toEqual(expected)
    expect(CurrentUserResponse.parse(await (await me(context, token)).json())).toEqual(expected)
  })

  test("purges the previous photo in the background", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()
    const first = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    const second = `avatars/${userId}/22222222-2222-2222-2222-222222222222.png`
    context.avatars.put(first)
    await confirm(context, token, { key: first })
    context.avatars.put(second)

    await confirm(context, token, { key: second })
    await context.settle()

    expect([...context.avatars.objects.keys()]).toEqual([second])
  })

  test("returns 400 avatar_not_uploaded for a key outside the caller's prefix and keeps the avatar", async () => {
    const context = setup()
    const { token } = await context.signUp()
    context.avatars.put("avatars/someone-else/11111111-1111-1111-1111-111111111111.jpg")

    const response = await confirm(context, token, { key: "avatars/someone-else/11111111-1111-1111-1111-111111111111.jpg" })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "avatar_not_uploaded" })
    expect(CurrentUserResponse.parse(await (await me(context, token)).json()).avatarUrl).toBeNull()
  })

  test("returns 400 avatar_not_uploaded when the object is missing", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()

    const response = await confirm(context, token, { key: `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg` })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "avatar_not_uploaded" })
  })

  test("returns 400 avatar_not_uploaded for an object of the wrong type or over 5 MB", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()
    const key = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    context.avatars.put(key, { contentType: "text/html", contentLength: 10 })
    expect((await confirm(context, token, { key })).status).toBe(400)

    context.avatars.put(key, { contentType: "image/jpeg", contentLength: 5 * 1024 * 1024 + 1 })
    const response = await confirm(context, token, { key })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "avatar_not_uploaded" })
  })

  test("returns 400 invalid_input without a key", async () => {
    const context = setup()
    const { token } = await context.signUp()

    const response = await confirm(context, token, {})

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
  })

  test("returns 503 storage_unavailable without storage", async () => {
    const context = setup({ storage: false })
    const { token, userId } = await context.signUp()

    const response = await confirm(context, token, { key: `avatars/${userId}/x.jpg` })

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "storage_unavailable" })
  })
})

describe("DELETE /v1/users/me/avatar", () => {
  test("returns 401 without a session and leaves storage untouched", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()
    const key = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    context.avatars.put(key)
    await confirm(context, token, { key })

    const response = await context.app.request("/v1/users/me/avatar", { method: "DELETE" })
    await context.settle()

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
    expect([...context.avatars.objects.keys()]).toEqual([key])
    expect(context.avatars.deleted).toEqual([])
  })

  test("returns 204, clears the avatar and purges the prefix", async () => {
    const context = setup()
    const { token, userId } = await context.signUp()
    const key = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    context.avatars.put(key)
    await confirm(context, token, { key })

    const response = await remove(context, token)
    await context.settle()

    expect(response.status).toBe(204)
    expect(CurrentUserResponse.parse(await (await me(context, token)).json()).avatarUrl).toBeNull()
    expect(context.avatars.objects.size).toBe(0)
  })

  test("is idempotent without a photo", async () => {
    const context = setup()
    const { token } = await context.signUp()

    expect((await remove(context, token)).status).toBe(204)
    expect((await remove(context, token)).status).toBe(204)
  })

  test("returns 503 storage_unavailable without storage", async () => {
    const context = setup({ storage: false })
    const { token } = await context.signUp()

    const response = await remove(context, token)

    expect(response.status).toBe(503)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "storage_unavailable" })
  })
})

describe("GET /v1/users/me without storage", () => {
  test("returns avatarUrl null even when the user has a stored key", async () => {
    const context = setup({ storage: false })
    const { token, userId } = await context.signUp()
    await context.repositories.userRepository.setAvatarKey({ id: userId, avatarKey: `avatars/${userId}/x.jpg` })

    expect(CurrentUserResponse.parse(await (await me(context, token)).json()).avatarUrl).toBeNull()
  })
})
