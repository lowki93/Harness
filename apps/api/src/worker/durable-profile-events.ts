import { logError } from "../shared/log"
import type { ProfileEvents } from "../shared/profile-events"
import type { DurableObjectNamespace } from "./durable-object-types"

// Workers: one Durable Object per user (`user_{id}`) holds that user's streams, so every isolate reaches the same hub (D16).
export const createDurableProfileEvents = (namespace: DurableObjectNamespace): ProfileEvents => {
  const send = (userId: string, path: string, body: unknown) =>
    namespace.get(namespace.idFromName(`user_${userId}`)).fetch(
      new Request(`https://profile-hub${path}`, { method: "POST", body: JSON.stringify(body) }),
    )
  const expectOk = (response: Response, path: string) => {
    if (!response.ok) throw new Error(`profile hub ${path} answered ${response.status}`)
  }
  return {
    open: async ({ userId, sessionId, profile }) => {
      try {
        const response = await send(userId, "/open", { userId, sessionId, profile })
        expectOk(response, "/open")
        if (response.body === null) throw new Error("profile hub /open answered no body")
        return response.body
      } catch (error) {
        logError("profile_stream_open_failed", error, { user_id: userId, session_id: sessionId })
        throw error
      }
    },
    // Failures reject: the service-side wrapper logs `profile_event_publish_failed` and keeps the write.
    publish: async (userId, profile) => {
      expectOk(await send(userId, "/publish", { userId, profile }), "/publish")
    },
    close: async (userId, scope) => {
      expectOk(await send(userId, "/close", { userId, scope }), "/close")
    },
  }
}
