import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createAvatarService } from "../../../src/identity/services/avatar-service"
import { AvatarMaxBytes, AvatarStorageError } from "../../../src/shared/avatar-storage"
import { createInMemoryAvatarStorage } from "../../shared/fakes/in-memory-avatar-storage"
import { setup } from "./support"

const HOUR = 60 * 60 * 1000

let info: Mock<typeof console.info>
let error: Mock<typeof console.error>
beforeEach(() => {
  info = spyOn(console, "info").mockImplementation(() => {})
  error = spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  info.mockRestore()
  error.mockRestore()
})

const lines = (spy: Mock<typeof console.info>) => spy.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)

const avatarSetup = async (options: { storage?: boolean } = {}) => {
  const harness = setup()
  const avatars = createInMemoryAvatarStorage({ now: harness.now })
  const tasks: Promise<unknown>[] = []
  const service = createAvatarService({
    users: harness.userRepository,
    now: harness.now,
    profileEvents: harness.profileEvents.events,
    ...(options.storage === false ? {} : { avatarStorage: avatars.storage }),
    background: (task) => void tasks.push(task),
  })
  const signedUp = await harness.signUpAndVerify({ email: "ada@example.com", password: "correct horse" })
  const authenticated = await harness.sessionService.authenticate(signedUp.token)
  if (!authenticated.ok) throw new Error("unexpected")
  const userId = authenticated.session.userId
  return { ...harness, avatars, service, userId, settle: async () => void (await Promise.all(tasks)) }
}

describe("AvatarService.requestUpload", () => {
  test("returns a presigned URL for 5 minutes and a key under the user's prefix", async () => {
    const { service, userId, now } = await avatarSetup()

    const result = await service.requestUpload({ userId, contentType: "image/png", contentLength: 1000 })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.key).toMatch(new RegExp(`^avatars/${userId}/[0-9a-f-]{36}\\.png$`))
    expect(result.expiresAt.getTime()).toBe(now().getTime() + 300_000)
    expect(result.uploadUrl).toContain("expires=300")
  })

  test.each([
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
  ] as const)("uses the %s extension .%s", async (contentType, extension) => {
    const { service, userId } = await avatarSetup()

    const result = await service.requestUpload({ userId, contentType, contentLength: 10 })

    expect(result).toMatchObject({ ok: true, key: expect.stringMatching(new RegExp(`\\.${extension}$`)) })
  })

  test("logs avatar_upload_requested with the user id only", async () => {
    const { service, userId } = await avatarSetup()

    const result = await service.requestUpload({ userId, contentType: "image/png", contentLength: 1000 })

    const line = lines(info).find((entry) => entry["message"] === "avatar_upload_requested")
    expect(line).toMatchObject({ user_id: userId })
    expect(JSON.stringify(line)).not.toContain(result.ok ? result.key : "unreachable")
  })

  test("answers too_many_attempts on the 11th request within an hour and logs avatar_throttled", async () => {
    const { service, userId } = await avatarSetup()
    for (let index = 0; index < 10; index++) {
      expect((await service.requestUpload({ userId, contentType: "image/png", contentLength: 1 })).ok).toBe(true)
    }

    const result = await service.requestUpload({ userId, contentType: "image/png", contentLength: 1 })

    expect(result).toEqual({ ok: false, code: "too_many_attempts" })
    expect(lines(info).find((entry) => entry["message"] === "avatar_throttled")).toMatchObject({ user_id: userId })
  })

  test("allows requests again once the hour passed", async () => {
    const { service, userId, advance } = await avatarSetup()
    for (let index = 0; index < 10; index++) await service.requestUpload({ userId, contentType: "image/png", contentLength: 1 })
    advance(HOUR + 1)

    const result = await service.requestUpload({ userId, contentType: "image/png", contentLength: 1 })

    expect(result.ok).toBe(true)
  })

  test("answers storage_unavailable without storage", async () => {
    const { service, userId } = await avatarSetup({ storage: false })

    const result = await service.requestUpload({ userId, contentType: "image/png", contentLength: 1 })

    expect(result).toEqual({ ok: false, code: "storage_unavailable" })
  })
})

describe("AvatarService.confirm", () => {
  const keyFor = (userId: string, name = "11111111-1111-1111-1111-111111111111.jpg") => `avatars/${userId}/${name}`

  test("stores the key and returns the profile", async () => {
    const { service, userId, avatars, userRepository } = await avatarSetup()
    avatars.put(keyFor(userId))

    const result = await service.confirm({ userId, key: keyFor(userId) })

    expect(result).toMatchObject({ ok: true, profile: { avatarKey: keyFor(userId) } })
    expect(await userRepository.findProfile(userId)).toMatchObject({ avatarKey: keyFor(userId) })
  })

  test("logs avatar_set with the user id only", async () => {
    const { service, userId, avatars } = await avatarSetup()
    avatars.put(keyFor(userId))

    await service.confirm({ userId, key: keyFor(userId) })

    const line = lines(info).find((entry) => entry["message"] === "avatar_set")
    expect(line).toMatchObject({ user_id: userId })
    expect(JSON.stringify(line)).not.toContain(keyFor(userId))
  })

  test("purges every other key under the prefix in the background and keeps the current one", async () => {
    const { service, userId, avatars, settle } = await avatarSetup()
    avatars.put(keyFor(userId, "old.jpg"))
    avatars.put(keyFor(userId, "abandoned.webp"))
    avatars.put(keyFor(userId))
    avatars.put("avatars/someone-else/theirs.jpg")

    await service.confirm({ userId, key: keyFor(userId) })
    await settle()

    expect([...avatars.objects.keys()].sort()).toEqual([keyFor(userId), "avatars/someone-else/theirs.jpg"].sort())
  })

  test("a purge failure logs avatar_cleanup_failed and does not fail the confirm", async () => {
    const { userId, avatars, userRepository, now } = await avatarSetup()
    const tasks: Promise<unknown>[] = []
    const service = createAvatarService({
      users: userRepository,
      now,
      // head works, listing for the purge fails
      avatarStorage: {
        ...avatars.storage,
        list: async () => {
          throw new AvatarStorageError("list failed")
        },
      },
      background: (task) => void tasks.push(task),
    })
    avatars.put(keyFor(userId))

    const result = await service.confirm({ userId, key: keyFor(userId) })
    await Promise.all(tasks)

    expect(result).toMatchObject({ ok: true })
    expect(lines(error).find((entry) => entry["message"] === "avatar_cleanup_failed")).toMatchObject({ user_id: userId })
  })

  test.each([
    ["a key outside the caller's prefix", (id: string) => `avatars/${id}x/y.jpg`],
    ["a key with a nested path", (id: string) => `avatars/${id}/a/b.jpg`],
    ["a key with a disallowed extension", (id: string) => `avatars/${id}/abc.gif`],
    ["a traversal", (id: string) => `avatars/${id}/../x.jpg`],
  ])("rejects %s with avatar_not_uploaded and leaves the avatar unchanged", async (_name, build) => {
    const { service, userId, avatars, userRepository } = await avatarSetup()
    const key = build(userId)
    avatars.put(key)

    const result = await service.confirm({ userId, key })

    expect(result).toEqual({ ok: false, code: "avatar_not_uploaded" })
    expect(await userRepository.findProfile(userId)).toMatchObject({ avatarKey: null })
  })

  test("rejects a missing object with avatar_not_uploaded", async () => {
    const { service, userId } = await avatarSetup()

    expect(await service.confirm({ userId, key: keyFor(userId) })).toEqual({ ok: false, code: "avatar_not_uploaded" })
  })

  test("rejects a wrong content type with avatar_not_uploaded", async () => {
    const { service, userId, avatars } = await avatarSetup()
    avatars.put(keyFor(userId), { contentType: "image/gif", contentLength: 10 })

    expect(await service.confirm({ userId, key: keyFor(userId) })).toEqual({ ok: false, code: "avatar_not_uploaded" })
  })

  test("rejects an object over 5 MB and accepts exactly 5 MB", async () => {
    const { service, userId, avatars } = await avatarSetup()
    avatars.put(keyFor(userId), { contentType: "image/jpeg", contentLength: AvatarMaxBytes + 1 })
    expect(await service.confirm({ userId, key: keyFor(userId) })).toEqual({ ok: false, code: "avatar_not_uploaded" })

    avatars.put(keyFor(userId), { contentType: "image/jpeg", contentLength: AvatarMaxBytes })
    expect(await service.confirm({ userId, key: keyFor(userId) })).toMatchObject({ ok: true })
  })

  test("answers storage_unavailable without storage and when the store fails", async () => {
    const without = await avatarSetup({ storage: false })
    expect(await without.service.confirm({ userId: without.userId, key: keyFor(without.userId) })).toEqual({
      ok: false,
      code: "storage_unavailable",
    })

    const failing = await avatarSetup()
    failing.avatars.put(keyFor(failing.userId))
    failing.avatars.failWith()
    expect(await failing.service.confirm({ userId: failing.userId, key: keyFor(failing.userId) })).toEqual({
      ok: false,
      code: "storage_unavailable",
    })
  })
})

describe("AvatarService.remove", () => {
  test("clears the key, purges the whole prefix in the background and logs avatar_removed", async () => {
    const { service, userId, avatars, userRepository, settle } = await avatarSetup()
    const key = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    avatars.put(key)
    await service.confirm({ userId, key })
    await settle()

    const result = await service.remove({ userId })
    await settle()

    expect(result).toEqual({ ok: true })
    expect(await userRepository.findProfile(userId)).toMatchObject({ avatarKey: null })
    expect([...avatars.objects.keys()]).toEqual([])
    expect(lines(info).find((entry) => entry["message"] === "avatar_removed")).toMatchObject({ user_id: userId })
  })

  test("is idempotent without a photo", async () => {
    const { service, userId } = await avatarSetup()

    expect(await service.remove({ userId })).toEqual({ ok: true })
    expect(await service.remove({ userId })).toEqual({ ok: true })
  })

  test("a purge failure logs avatar_cleanup_failed and still succeeds", async () => {
    const { service, userId, avatars, settle } = await avatarSetup()
    avatars.put(`avatars/${userId}/x.jpg`)
    avatars.failWith()

    const result = await service.remove({ userId })
    await settle()

    expect(result).toEqual({ ok: true })
    expect(lines(error).find((entry) => entry["message"] === "avatar_cleanup_failed")).toMatchObject({ user_id: userId })
  })

  test("answers storage_unavailable without storage", async () => {
    const { service, userId } = await avatarSetup({ storage: false })

    expect(await service.remove({ userId })).toEqual({ ok: false, code: "storage_unavailable" })
  })
})

describe("AvatarService live events", () => {
  const key = (userId: string) => `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`

  test("confirm publishes the profile with the new avatar url", async () => {
    const { service, userId, avatars, profileEvents } = await avatarSetup()
    avatars.put(key(userId))

    await service.confirm({ userId, key: key(userId) })

    expect(profileEvents.published).toEqual([
      { userId, profile: { email: "ada@example.com", username: null, fullName: null, avatarUrl: `https://media.test/${key(userId)}` } },
    ])
  })

  test("remove publishes the profile with a null avatar url", async () => {
    const { service, userId, profileEvents } = await avatarSetup()

    await service.remove({ userId })

    expect(profileEvents.published).toEqual([
      { userId, profile: { email: "ada@example.com", username: null, fullName: null, avatarUrl: null } },
    ])
  })

  test("publishes nothing when confirm is refused or storage is unavailable", async () => {
    const { service, userId, profileEvents } = await avatarSetup()
    await service.confirm({ userId, key: key(userId) })
    const bare = await avatarSetup({ storage: false })
    await bare.service.remove({ userId: bare.userId })

    expect(profileEvents.published).toEqual([])
    expect(bare.profileEvents.published).toEqual([])
  })

  test("a failing adapter is logged and the write still succeeds", async () => {
    const { service, userId, avatars, profileEvents } = await avatarSetup()
    avatars.put(key(userId))
    profileEvents.failWith(new Error("hub down"))

    const result = await service.confirm({ userId, key: key(userId) })

    expect(result).toMatchObject({ ok: true })
    expect(lines(error).find((entry) => entry["message"] === "profile_event_publish_failed")).toMatchObject({ user_id: userId })
  })
})
