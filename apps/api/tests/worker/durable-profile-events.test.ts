import { describe, expect, test } from "bun:test"

import { createDurableProfileEvents } from "../../src/worker/durable-profile-events"
import type { DurableObjectNamespace } from "../../src/worker/durable-object-types"

const profile = { email: "ada@example.com", username: "ada", fullName: null, avatarUrl: null }

const setup = (respond: (request: Request) => Response = () => new Response(null, { status: 204 })) => {
  const calls: { name: string; path: string; method: string; body: unknown }[] = []
  const namespace: DurableObjectNamespace = {
    idFromName: (name) => ({ name }),
    get: (id) => ({
      fetch: async (request) => {
        const text = await request.clone().text()
        calls.push({
          name: (id as { name: string }).name,
          path: new URL(request.url).pathname,
          method: request.method,
          body: text === "" ? undefined : JSON.parse(text),
        })
        return respond(request)
      },
    }),
  }
  return { calls, events: createDurableProfileEvents(namespace) }
}

describe("durable profile events", () => {
  test("opens the stream through the object named after the user and returns its body", async () => {
    const body = new ReadableStream<Uint8Array>()
    const { events, calls } = setup(() => new Response(body, { status: 200 }))

    const stream = await events.open({ userId: "u1", sessionId: "s1", profile })

    expect(stream).toBe(body as unknown as ReadableStream<Uint8Array>)
    expect(calls).toEqual([
      { name: "user_u1", path: "/open", method: "POST", body: { userId: "u1", sessionId: "s1", profile } },
    ])
  })

  test("fails the open when the object answers an error", async () => {
    const { events } = setup(() => new Response("boom", { status: 500 }))

    await expect(events.open({ userId: "u1", sessionId: "s1", profile })).rejects.toThrow()
  })

  test("publishes the profile event to the object of the user", async () => {
    const { events, calls } = setup()

    await events.publish("u2", { type: "profile", profile })

    expect(calls).toEqual([
      { name: "user_u2", path: "/publish", method: "POST", body: { userId: "u2", event: { type: "profile", profile } } },
    ])
  })

  test("publishes a notifications signal to the object of the user", async () => {
    const { events, calls } = setup()

    await events.publish("u2", { type: "notifications" })

    expect(calls).toEqual([
      { name: "user_u2", path: "/publish", method: "POST", body: { userId: "u2", event: { type: "notifications" } } },
    ])
  })

  test("closes streams by scope through the object of the user", async () => {
    const { events, calls } = setup()

    await events.close("u3", { kind: "others", keepSessionId: "s9" })

    expect(calls).toEqual([
      { name: "user_u3", path: "/close", method: "POST", body: { userId: "u3", scope: { kind: "others", keepSessionId: "s9" } } },
    ])
  })

  test("rejects a publish the object refused so the caller logs it", async () => {
    const { events } = setup(() => new Response("boom", { status: 500 }))

    await expect(events.publish("u2", { type: "notifications" })).rejects.toThrow()
  })
})
