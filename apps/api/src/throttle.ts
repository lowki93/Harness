export interface ThrottleOptions {
  readonly limit: number
  readonly windowMs: number
  // When set, reaching the limit blocks the key for this long, whatever leaves the window meanwhile.
  readonly blockMs?: number
  readonly now: () => Date
}

interface Hit {
  readonly id: number
  readonly at: number
}

interface Entry {
  hits: Hit[]
  blockedUntil: number | undefined
}

// shortcut: in-memory throttle state, resets on restart and is not shared across instances; move to the database at the first multi-instance deployment
export const createThrottle = ({ limit, windowMs, blockMs, now }: ThrottleOptions) => {
  const entries = new Map<string, Entry>()
  let nextHitId = 0

  // Drops hits older than the window, a block that ended (with the hits it rested on), and the entries left with nothing to remember.
  const prune = (current: number) => {
    for (const [key, entry] of entries) {
      if (entry.blockedUntil !== undefined && entry.blockedUntil <= current) {
        entry.blockedUntil = undefined
        entry.hits = []
      }
      entry.hits = entry.hits.filter((hit) => current - hit.at < windowMs)
      if (entry.hits.length === 0 && entry.blockedUntil === undefined) entries.delete(key)
    }
  }

  const blockedAt = (key: string, current: number) => {
    const entry = entries.get(key)
    if (entry === undefined) return false
    return blockMs === undefined ? entry.hits.length >= limit : (entry.blockedUntil ?? 0) > current
  }

  // Counts one hit and returns its id, and whether it is the one that started a block. A block starts when the
  // hits reach the limit; the hits stay, so the block is active only while it still rests on that many counted hits.
  const count = (key: string, current: number) => {
    const entry = entries.get(key) ?? { hits: [], blockedUntil: undefined }
    const id = nextHitId++
    entry.hits.push({ id, at: current })
    const startsBlock = blockMs !== undefined && entry.hits.length >= limit
    if (startsBlock) entry.blockedUntil = current + blockMs
    entries.set(key, entry)
    return { id, startsBlock }
  }

  return {
    isBlocked: (key: string) => {
      const current = now().getTime()
      prune(current)
      return blockedAt(key, current)
    },

    record: (key: string) => {
      const current = now().getTime()
      prune(current)
      count(key, current)
    },

    // Atomic check-and-count: no await sits between the check and the count, so concurrent callers cannot all pass.
    // Returns undefined when the key is blocked. The ticket's release() forgets the key's hits (a success) unless a
    // block that this ticket did not start is active.
    acquire: (key: string) => {
      const current = now().getTime()
      prune(current)
      if (blockedAt(key, current)) return undefined
      const { id, startsBlock } = count(key, current)
      return {
        release: () => {
          if (startsBlock || !blockedAt(key, now().getTime())) entries.delete(key)
        },
        // Undoes this attempt only: removes its own hit, whatever order concurrent attempts settle in. A block
        // that no longer rests on `limit` counted hits is lifted; one resting on real failures stays.
        cancel: () => {
          const entry = entries.get(key)
          if (entry === undefined) return
          entry.hits = entry.hits.filter((hit) => hit.id !== id)
          if (entry.blockedUntil !== undefined && entry.hits.length < limit) entry.blockedUntil = undefined
          if (entry.hits.length === 0 && entry.blockedUntil === undefined) entries.delete(key)
        },
      }
    },

    trackedKeys: () => [...entries.keys()],
  }
}

const MINUTE_MS = 60 * 1000
// ADR 0012: 5 failed log ins per email in 15 minutes block that email for 15 minutes; 10 sign-ups per IP per hour.
const LOG_IN_FAILURE_LIMIT = 5
const LOG_IN_WINDOW_MS = 15 * MINUTE_MS
const SIGN_UP_LIMIT = 10
const SIGN_UP_WINDOW_MS = 60 * MINUTE_MS
// Shared bucket for a caller whose connection IP is unknown: stricter, never open.
export const UNKNOWN_SOURCE = "unknown"

// One pair of throttles per app instance (D18).
export const createAuthThrottles = (now: () => Date) => ({
  logIn: createThrottle({ limit: LOG_IN_FAILURE_LIMIT, windowMs: LOG_IN_WINDOW_MS, blockMs: LOG_IN_WINDOW_MS, now }),
  signUp: createThrottle({ limit: SIGN_UP_LIMIT, windowMs: SIGN_UP_WINDOW_MS, now }),
})

export type Throttle = ReturnType<typeof createThrottle>
