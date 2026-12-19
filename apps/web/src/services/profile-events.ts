import type { components } from "@harness/web-client"

export type ProfileEvent = components["schemas"]["ProfileEvent"]

const eventsPath = "/api/v1/users/me/events"
const firstDelayMs = 1_000
const maxDelayMs = 30_000
const jitterShare = 0.25
// EventSource.CLOSED: the browser gave up, so the reopening is ours (D27). Any other error is retried natively.
const closedState = 2

let live = false

// True while the stream is delivering: Signed-in then skips its reload on show (AC7, AC9).
export const isProfileLive = () => live

interface Options {
  readonly onProfile: (profile: ProfileEvent) => void
  // The notifications changed (created or read); the event carries no data, the list is refetched.
  readonly onNotifications?: () => void
  readonly onLiveChange?: (live: boolean) => void
  readonly random?: () => number
}

// One EventSource for the signed-in session. Returns the function that closes it for good (AC14).
export const openProfileEvents = ({ onProfile, onNotifications, onLiveChange, random = Math.random }: Options): (() => void) => {
  let source: EventSource | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let stopped = false

  const setLive = (next: boolean) => {
    if (live === next) return
    live = next
    onLiveChange?.(next)
  }

  const connect = () => {
    const current = new EventSource(new URL(eventsPath, window.location.origin))
    source = current
    current.addEventListener("profile", (event) => {
      let profile: ProfileEvent
      try {
        profile = JSON.parse(event.data) as ProfileEvent
      } catch {
        return
      }
      attempt = 0
      setLive(true)
      onProfile(profile)
    })
    current.addEventListener("notifications", () => onNotifications?.())
    current.onerror = () => {
      setLive(false)
      if (stopped || current.readyState !== closedState) return
      const base = Math.min(firstDelayMs * 2 ** attempt, maxDelayMs)
      attempt += 1
      timer = setTimeout(connect, base * (1 + jitterShare * random()))
    }
  }

  connect()

  return () => {
    stopped = true
    clearTimeout(timer)
    source?.close()
    setLive(false)
  }
}
