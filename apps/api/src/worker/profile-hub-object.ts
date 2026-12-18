import { z } from "zod"

import { ProfileHub } from "../shared/profile-hub"
import type { DurableObjectState } from "./durable-object-types"

const profile = z.strictObject({
  email: z.string(),
  username: z.string().nullable(),
  fullName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
})
const streamEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("profile"), profile }),
  z.strictObject({ type: z.literal("notifications") }),
])
const scope = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), sessionId: z.string() }),
  z.object({ kind: z.literal("others"), keepSessionId: z.string() }),
  z.object({ kind: z.literal("all") }),
])
const open = z.object({ userId: z.string(), sessionId: z.string(), profile })
const publish = z.strictObject({ userId: z.string(), event: streamEvent })
const close = z.object({ userId: z.string(), scope })

const STREAM_HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-cache",
  "x-accel-buffering": "no",
}

// The Durable Object `user_{id}`: the same ProfileHub as on Bun, behind internal routes the Worker calls (D16).
export class ProfileHubObject {
  readonly #hub = new ProfileHub()

  constructor(_state: DurableObjectState, _env: unknown) {}

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname
    if (request.method !== "POST" || !["/open", "/publish", "/close"].includes(path)) {
      return new Response(null, { status: 404 })
    }
    const body: unknown = await request.json().catch(() => undefined)
    if (path === "/open") {
      const parsed = open.safeParse(body)
      if (!parsed.success) return new Response(null, { status: 400 })
      const { userId, sessionId, profile } = parsed.data
      return new Response(this.#hub.subscribe(userId, sessionId, profile), { status: 200, headers: STREAM_HEADERS })
    }
    if (path === "/publish") {
      const parsed = publish.safeParse(body)
      if (!parsed.success) return new Response(null, { status: 400 })
      this.#hub.publish(parsed.data.userId, parsed.data.event)
      return new Response(null, { status: 204 })
    }
    const parsed = close.safeParse(body)
    if (!parsed.success) return new Response(null, { status: 400 })
    this.#hub.close(parsed.data.userId, parsed.data.scope)
    return new Response(null, { status: 204 })
  }
}
