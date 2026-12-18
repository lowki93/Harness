import { describe, expect, test } from "bun:test"

import { ProfileHubObject } from "../../src/worker/profile-hub-object"

const profile = { email: "ada@example.com", username: "ada", fullName: null, avatarUrl: null }
const next = { ...profile, username: "grace" }

const post = (path: string, body: unknown) =>
  new Request(`https://hub.internal${path}`, { method: "POST", body: JSON.stringify(body) })

const read = async (reader: { read: () => Promise<{ value?: Uint8Array | undefined }> }) =>
  new TextDecoder().decode((await reader.read()).value)

const setup = () => new ProfileHubObject({}, {})

describe("profile hub object", () => {
  test("answers /open with an event stream that starts with the profile", async () => {
    const hub = setup()

    const response = await hub.fetch(post("/open", { userId: "u1", sessionId: "s1", profile }))

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/event-stream")
    const reader = response.body!.getReader()
    expect(await read(reader)).toBe(`event: profile\ndata: ${JSON.stringify(profile)}\n\n`)
    expect(await read(reader)).toBe("event: notifications\ndata: {}\n\n")
  })

  test("applies /publish to the open streams of the user", async () => {
    const hub = setup()
    const reader = (await hub.fetch(post("/open", { userId: "u1", sessionId: "s1", profile }))).body!.getReader()
    await read(reader)
    await read(reader)

    const response = await hub.fetch(post("/publish", { userId: "u1", event: { type: "profile", profile: next } }))

    expect(response.status).toBe(204)
    expect(await read(reader)).toBe(`event: profile\ndata: ${JSON.stringify(next)}\n\n`)
  })

  test("applies a notifications /publish to the open streams of the user", async () => {
    const hub = setup()
    const reader = (await hub.fetch(post("/open", { userId: "u1", sessionId: "s1", profile }))).body!.getReader()
    await read(reader)
    await read(reader)

    const response = await hub.fetch(post("/publish", { userId: "u1", event: { type: "notifications" } }))

    expect(response.status).toBe(204)
    expect(await read(reader)).toBe("event: notifications\ndata: {}\n\n")
  })

  test("applies /close by scope and leaves the other sessions open", async () => {
    const hub = setup()
    const closed = (await hub.fetch(post("/open", { userId: "u1", sessionId: "s1", profile }))).body!.getReader()
    const kept = (await hub.fetch(post("/open", { userId: "u1", sessionId: "s2", profile }))).body!.getReader()
    await read(closed)
    await read(closed)
    await read(kept)
    await read(kept)

    const response = await hub.fetch(post("/close", { userId: "u1", scope: { kind: "session", sessionId: "s1" } }))
    await hub.fetch(post("/publish", { userId: "u1", event: { type: "profile", profile: next } }))

    expect(response.status).toBe(204)
    expect((await closed.read()).done).toBe(true)
    expect(await read(kept)).toBe(`event: profile\ndata: ${JSON.stringify(next)}\n\n`)
  })

  test.each([
    ["/open", { nope: true }],
    ["/publish", { userId: 1 }],
    ["/publish", { userId: "u1", profile }],
    ["/publish", { userId: "u1", event: { type: "unknown" } }],
    ["/publish", { userId: "u1", event: { type: "notifications", extra: true } }],
    ["/publish", { userId: "u1", event: { type: "profile", profile: { ...profile, extra: true } } }],
    ["/close", { userId: "u1", scope: { kind: "bogus" } }],
  ])("answers 400 for a malformed %s body", async (path, body) => {
    const response = await setup().fetch(post(path, body))

    expect(response.status).toBe(400)
  })

  test("answers 404 for an unknown path", async () => {
    const response = await setup().fetch(post("/other", {}))

    expect(response.status).toBe(404)
  })
})
