export interface ThrottleOptions {
  readonly limit: number
  readonly windowMs: number
  readonly now: () => Date
}

interface LogInThrottleOptions extends ThrottleOptions {
  // Reaching the limit blocks the key for this long, whatever leaves the window meanwhile.
  readonly blockMs: number
}

// shortcut: in-memory throttle state, resets on restart and is not shared across instances; move to the database at the first multi-instance deployment
export const createThrottle = ({ limit, windowMs, now }: ThrottleOptions) => {
  const hits = new Map<string, number[]>()

  const prune = (current: number) => {
    for (const [key, times] of hits) {
      const recent = times.filter((time) => current - time < windowMs)
      if (recent.length === 0) hits.delete(key)
      else hits.set(key, recent)
    }
  }

  return {
    isBlocked: (key: string) => {
      prune(now().getTime())
      return (hits.get(key)?.length ?? 0) >= limit
    },

    record: (key: string) => {
      const current = now().getTime()
      prune(current)
      hits.set(key, [...(hits.get(key) ?? []), current])
    },

    trackedKeys: () => [...hits.keys()],
  }
}

interface LogInEntry {
  failures: number[]
  inFlight: number
  blockedUntil: number | undefined
}

// Log-in throttle: only real failures block a key. An attempt in flight is a reservation that caps bursts at `limit`
// attempts; it turns into a failure, a success or nothing when it settles, and nothing is ever lifted.
// shortcut: in-memory throttle state, resets on restart and is not shared across instances; move to the database at the first multi-instance deployment
export const createLogInThrottle = ({ limit, windowMs, blockMs, now }: LogInThrottleOptions) => {
  const entries = new Map<string, LogInEntry>()

  // Ages the entry: drops failures that left the window and ends an elapsed block.
  const settle = (entry: LogInEntry, current: number) => {
    entry.failures = entry.failures.filter((time) => current - time < windowMs)
    if (entry.blockedUntil !== undefined && entry.blockedUntil <= current) {
      entry.blockedUntil = undefined
      entry.failures = []
    }
    return entry
  }

  const forgetIdle = (key: string, entry: LogInEntry) => {
    if (entry.inFlight === 0 && entry.failures.length === 0 && entry.blockedUntil === undefined) entries.delete(key)
  }

  const prune = (current: number) => {
    for (const [key, entry] of [...entries]) {
      settle(entry, current)
      forgetIdle(key, entry)
    }
  }

  return {
    // Atomic check-and-reserve: no await sits between the check and the reservation, so concurrent callers cannot all
    // pass. Returns undefined when the key is blocked or `failures + in flight` reached the limit. The ticket settles
    // once: the first of fail(), succeed() and cancel() wins.
    acquire: (key: string) => {
      const current = now().getTime()
      prune(current)
      const entry = entries.get(key) ?? { failures: [], inFlight: 0, blockedUntil: undefined }
      if (entry.blockedUntil !== undefined || entry.failures.length + entry.inFlight >= limit) return undefined
      entry.inFlight += 1
      entries.set(key, entry)

      let settled = false
      const finish = (apply: (entry: LogInEntry, at: number) => void) => () => {
        if (settled) return
        settled = true
        const at = now().getTime()
        // Re-age at settle time: failures may have left the window while this ticket was in flight. The entry is never
        // forgotten while a ticket is in flight, so it is still the one stored under `key`.
        settle(entry, at)
        entry.inFlight -= 1
        apply(entry, at)
        forgetIdle(key, entry)
      }

      return {
        // A wrong password: counts, and starts the block at the limit.
        fail: finish((live, at) => {
          live.failures.push(at)
          if (live.failures.length >= limit) live.blockedUntil = at + blockMs
        }),
        // A right password clears the failure count, so a typo streak does not add up over days. During a block it
        // clears nothing: a block of real failures is never lifted.
        succeed: finish((live) => {
          if (live.blockedUntil === undefined) live.failures = []
        }),
        // The attempt threw (a failure of ours, not a guess): counts for nothing.
        cancel: finish(() => {}),
      }
    },

    // Clears the failures and the block of a key, e.g. after a password reset proved control of the address. Tickets
    // in flight stay and settle normally.
    forget: (key: string) => {
      const entry = entries.get(key)
      if (entry === undefined) return
      entry.failures = []
      entry.blockedUntil = undefined
      forgetIdle(key, entry)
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
// D21: at most 5 verification emails per address per hour, across sign-up, log in and resend.
const VERIFICATION_SEND_LIMIT = 5
const VERIFICATION_SEND_WINDOW_MS = 60 * MINUTE_MS
// D23: password reset is capped per connection IP (10 requests and 20 confirms per hour) and per User (10 wrong codes
// per hour across tokens).
const RESET_REQUEST_LIMIT = 10
const RESET_CONFIRM_LIMIT = 20
const RESET_WRONG_CODE_LIMIT = 10
const RESET_WINDOW_MS = 60 * MINUTE_MS

export const createSignUpThrottle = (now: () => Date) =>
  createThrottle({ limit: SIGN_UP_LIMIT, windowMs: SIGN_UP_WINDOW_MS, now })

export const createLogInAttemptThrottle = (now: () => Date) =>
  createLogInThrottle({ limit: LOG_IN_FAILURE_LIMIT, windowMs: LOG_IN_WINDOW_MS, blockMs: LOG_IN_WINDOW_MS, now })

export const createVerificationSendThrottle = (now: () => Date) =>
  createThrottle({ limit: VERIFICATION_SEND_LIMIT, windowMs: VERIFICATION_SEND_WINDOW_MS, now })

// D23: wrong current passwords are throttled like log in, per User: 5 in 15 minutes.
export const createPasswordCheckThrottle = (now: () => Date) =>
  createLogInThrottle({ limit: LOG_IN_FAILURE_LIMIT, windowMs: LOG_IN_WINDOW_MS, blockMs: LOG_IN_WINDOW_MS, now })

export const createResetRequestThrottle = (now: () => Date) =>
  createThrottle({ limit: RESET_REQUEST_LIMIT, windowMs: RESET_WINDOW_MS, now })

export const createResetConfirmThrottle = (now: () => Date) =>
  createThrottle({ limit: RESET_CONFIRM_LIMIT, windowMs: RESET_WINDOW_MS, now })

export const createResetWrongCodeThrottle = (now: () => Date) =>
  createThrottle({ limit: RESET_WRONG_CODE_LIMIT, windowMs: RESET_WINDOW_MS, now })

// D27: at most 10 upload URLs per user per hour.
const AVATAR_UPLOAD_LIMIT = 10
const AVATAR_UPLOAD_WINDOW_MS = 60 * MINUTE_MS

export const createAvatarUploadThrottle = (now: () => Date) =>
  createThrottle({ limit: AVATAR_UPLOAD_LIMIT, windowMs: AVATAR_UPLOAD_WINDOW_MS, now })
