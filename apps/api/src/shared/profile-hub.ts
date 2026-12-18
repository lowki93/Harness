import { logInfo } from "./log"
import type { ProfileEventData, ProfileStreamEvent, StreamCloseReason, StreamScope } from "./profile-events"

export const PING_INTERVAL_MS = 25_000
export const STREAM_LIFETIME_MS = 30 * 60_000

// Injected so tests move time by hand.
export interface Timers {
  readonly setInterval: (callback: () => void, delay: number) => unknown
  readonly clearInterval: (handle: unknown) => void
  readonly setTimeout: (callback: () => void, delay: number) => unknown
  readonly clearTimeout: (handle: unknown) => void
}

export const realTimers: Timers = {
  setInterval: (callback, delay) => setInterval(callback, delay),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
  setTimeout: (callback, delay) => setTimeout(callback, delay),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

interface OpenStream {
  readonly sessionId: string
  readonly controller: ReadableStreamDefaultController<Uint8Array>
  readonly stop: () => void
  readonly finish: (reason: StreamCloseReason, end: boolean) => void
}

const encoder = new TextEncoder()
const sse = (name: string, data: unknown) => encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
const profileEvent = (profile: ProfileEventData) => sse("profile", profile)
const notificationsEvent = () => sse("notifications", {})
const encode = (event: ProfileStreamEvent) => (event.type === "profile" ? profileEvent(event.profile) : notificationsEvent())
const ping = encoder.encode(": ping\n\n")

const matches = (scope: StreamScope, sessionId: string) => {
  switch (scope.kind) {
    case "session":
      return sessionId === scope.sessionId
    case "others":
      return sessionId !== scope.keepSessionId
    case "all":
      return true
  }
}

// The open SSE streams of each user (D4): fans a profile out to one user only and ends streams by scope.
// Logs ids only (D21).
export class ProfileHub {
  readonly #timers: Timers
  readonly #streams = new Map<string, Set<OpenStream>>()

  constructor({ timers = realTimers }: { readonly timers?: Timers } = {}) {
    this.#timers = timers
  }

  // The first events are the given profile then `notifications`, so a reconnect catches the badge up (D19); a ping keeps the connection alive; the stream ends after its lifetime.
  subscribe(userId: string, sessionId: string, profile: ProfileEventData): ReadableStream<Uint8Array> {
    let open: OpenStream | undefined
    const finish = (reason: StreamCloseReason, end: boolean) => {
      if (open === undefined || !this.#remove(userId, open)) return
      open.stop()
      if (end) {
        try {
          open.controller.close()
        } catch {
          // Already closed by the client.
        }
      }
      logInfo("profile_stream_closed", { user_id: userId, session_id: sessionId, reason })
    }
    return new ReadableStream<Uint8Array>({
      start: (controller) => {
        const pingTimer = this.#timers.setInterval(() => controller.enqueue(ping), PING_INTERVAL_MS)
        const lifetimeTimer = this.#timers.setTimeout(() => finish("lifetime", true), STREAM_LIFETIME_MS)
        open = {
          sessionId,
          controller,
          finish,
          stop: () => {
            this.#timers.clearInterval(pingTimer)
            this.#timers.clearTimeout(lifetimeTimer)
          },
        }
        controller.enqueue(profileEvent(profile))
        controller.enqueue(notificationsEvent())
        const own = this.#streams.get(userId) ?? new Set<OpenStream>()
        own.add(open)
        this.#streams.set(userId, own)
        logInfo("profile_stream_opened", { user_id: userId, session_id: sessionId })
      },
      cancel: () => finish("client_left", false),
    })
  }

  // Answers how many streams were reached.
  publish(userId: string, event: ProfileStreamEvent): number {
    const own = this.#streams.get(userId)
    const data = encode(event)
    let count = 0
    for (const stream of own ?? []) {
      stream.controller.enqueue(data)
      count += 1
    }
    logInfo(event.type === "profile" ? "profile_event_published" : "notifications_event_published", {
      user_id: userId,
      count: String(count),
    })
    return count
  }

  close(userId: string, scope: StreamScope): void {
    for (const stream of [...(this.#streams.get(userId) ?? [])]) {
      if (matches(scope, stream.sessionId)) stream.finish("session_ended", true)
    }
  }

  size(userId: string): number {
    return this.#streams.get(userId)?.size ?? 0
  }

  #remove(userId: string, stream: OpenStream): boolean {
    const own = this.#streams.get(userId)
    if (own === undefined || !own.delete(stream)) return false
    if (own.size === 0) this.#streams.delete(userId)
    return true
  }
}
