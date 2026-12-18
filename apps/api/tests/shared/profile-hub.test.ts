import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { PING_INTERVAL_MS, ProfileHub, STREAM_LIFETIME_MS } from "../../src/shared/profile-hub"
import type { ProfileEventData } from "../../src/shared/profile-events"
import { createFakeTimers } from "./fakes/fake-timers"

const ada: ProfileEventData = { email: "ada@example.com", username: "ada", fullName: "Ada Lovelace", avatarUrl: null }
const grace: ProfileEventData = { email: "grace@example.com", username: "grace", fullName: null, avatarUrl: null }

const eventText = (profile: ProfileEventData) => `event: profile\ndata: ${JSON.stringify(profile)}\n\n`
const notificationsText = "event: notifications\ndata: {}\n\n"

// Reads a stream the test controls: `next()` gets what was written since the last call.
const reader = (stream: ReadableStream<Uint8Array>) => {
  const source = stream.getReader()
  const decoder = new TextDecoder()
  return {
    next: async () => decoder.decode((await source.read()).value),
    // The two events every stream starts with: `profile` then `notifications`.
    opened: async () => {
      const first = decoder.decode((await source.read()).value)
      const second = decoder.decode((await source.read()).value)
      return first + second
    },
    // Everything left until the stream ends (the test closes it first).
    rest: async () => {
      let text = ""
      for (;;) {
        const chunk = await source.read()
        if (chunk.done) return text
        text += decoder.decode(chunk.value)
      }
    },
    cancel: () => source.cancel(),
  }
}

let logged: Mock<typeof console.info>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const setup = () => {
  const fake = createFakeTimers()
  const hub = new ProfileHub({ timers: fake.timers })
  return { hub, ...fake }
}

describe("ProfileHub", () => {
  test("a published profile reaches every stream of that user and none of another user", async () => {
    const { hub } = setup()
    const first = reader(hub.subscribe("u1", "s1", ada))
    const second = reader(hub.subscribe("u1", "s2", ada))
    const other = reader(hub.subscribe("u2", "s3", grace))
    await Promise.all([first.opened(), second.opened(), other.opened()])

    const reached = hub.publish("u1", { type: "profile", profile: { ...ada, username: "countess" } })
    hub.close("u1", { kind: "all" })
    hub.close("u2", { kind: "all" })

    expect(reached).toBe(2)
    expect(await first.rest()).toBe(eventText({ ...ada, username: "countess" }))
    expect(await second.rest()).toBe(eventText({ ...ada, username: "countess" }))
    expect(await other.rest()).toBe("")
  })

  test("a new stream starts with the profile then a notifications event", async () => {
    const { hub } = setup()
    const stream = reader(hub.subscribe("u1", "s1", ada))

    expect(await stream.opened()).toBe(eventText(ada) + notificationsText)
  })

  test("a notifications signal reaches every stream of that user and none of another user", async () => {
    const { hub } = setup()
    const first = reader(hub.subscribe("u1", "s1", ada))
    const second = reader(hub.subscribe("u1", "s2", ada))
    const other = reader(hub.subscribe("u2", "s3", grace))
    await Promise.all([first.opened(), second.opened(), other.opened()])

    const reached = hub.publish("u1", { type: "notifications" })
    hub.close("u1", { kind: "all" })
    hub.close("u2", { kind: "all" })

    expect(reached).toBe(2)
    expect(await first.rest()).toBe(notificationsText)
    expect(await second.rest()).toBe(notificationsText)
    expect(await other.rest()).toBe("")
  })

  test("logs notifications_event_published with the user id and count", async () => {
    const { hub } = setup()
    const stream = reader(hub.subscribe("u1", "s1", ada))
    await stream.opened()
    logged.mockClear()

    hub.publish("u1", { type: "notifications" })

    const lines = logged.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, string>)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ message: "notifications_event_published", user_id: "u1", count: "1" })
  })

  test("publishing to a user with no stream reaches nobody", () => {
    const { hub } = setup()

    expect(hub.publish("nobody", { type: "profile", profile: ada })).toBe(0)
  })

  test("a ping comment is sent every 25 seconds", async () => {
    const { hub, advance } = setup()
    const stream = reader(hub.subscribe("u1", "s1", ada))
    await stream.opened()

    advance(PING_INTERVAL_MS - 1)
    hub.publish("u1", { type: "profile", profile: grace }) // nothing but this event arrives before the 25 s mark
    expect(await stream.next()).toBe(eventText(grace))
    advance(1)
    expect(await stream.next()).toBe(": ping\n\n")
    advance(PING_INTERVAL_MS)
    expect(await stream.next()).toBe(": ping\n\n")
  })

  test("the stream ends after 30 minutes", async () => {
    const { hub, advance } = setup()
    const stream = reader(hub.subscribe("u1", "s1", ada))
    await stream.opened()

    advance(STREAM_LIFETIME_MS)

    expect(await stream.rest()).not.toContain("profile")
    expect(hub.size("u1")).toBe(0)
  })

  test("a stream the client cancels is removed and its timers stop", async () => {
    const { hub, pending } = setup()
    const stream = reader(hub.subscribe("u1", "s1", ada))
    await stream.opened()
    expect(hub.size("u1")).toBe(1)

    await stream.cancel()

    expect(hub.size("u1")).toBe(0)
    expect(pending()).toBe(0)
  })

  test("closing by session ends only that session's streams", async () => {
    const { hub } = setup()
    const closed = reader(hub.subscribe("u1", "s1", ada))
    const kept = reader(hub.subscribe("u1", "s2", ada))
    await Promise.all([closed.opened(), kept.opened()])

    hub.close("u1", { kind: "session", sessionId: "s1" })

    expect(await closed.rest()).toBe("")
    expect(hub.size("u1")).toBe(1)
    hub.publish("u1", { type: "profile", profile: grace })
    expect(await kept.next()).toBe(eventText(grace))
  })

  test("closing others keeps the given session's streams", async () => {
    const { hub } = setup()
    const closed = reader(hub.subscribe("u1", "s1", ada))
    const kept = reader(hub.subscribe("u1", "s2", ada))
    await Promise.all([closed.opened(), kept.opened()])

    hub.close("u1", { kind: "others", keepSessionId: "s2" })

    expect(await closed.rest()).toBe("")
    expect(hub.size("u1")).toBe(1)
  })

  test("closing all ends every stream of the user and leaves other users alone", async () => {
    const { hub } = setup()
    const first = reader(hub.subscribe("u1", "s1", ada))
    const second = reader(hub.subscribe("u1", "s2", ada))
    hub.subscribe("u2", "s3", grace)
    await Promise.all([first.opened(), second.opened()])

    hub.close("u1", { kind: "all" })

    expect(await first.rest()).toBe("")
    expect(await second.rest()).toBe("")
    expect(hub.size("u1")).toBe(0)
    expect(hub.size("u2")).toBe(1)
  })

  test("logs open and close with ids and the reason, never the profile", async () => {
    const { hub } = setup()
    const stream = reader(hub.subscribe("u1", "s1", ada))
    await stream.opened()
    hub.publish("u1", { type: "profile", profile: ada })
    hub.close("u1", { kind: "all" })

    const lines = logged.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, string>)

    expect(lines.map((line) => line["message"])).toEqual([
      "profile_stream_opened",
      "profile_event_published",
      "profile_stream_closed",
    ])
    expect(lines[0]).toMatchObject({ user_id: "u1", session_id: "s1" })
    expect(lines[1]).toMatchObject({ user_id: "u1", count: "1" })
    expect(lines[2]).toMatchObject({ user_id: "u1", session_id: "s1", reason: "session_ended" })
    expect(JSON.stringify(lines)).not.toContain("ada@example.com")
  })
})
