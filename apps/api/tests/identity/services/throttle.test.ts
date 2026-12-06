import { describe, expect, test } from "bun:test"

import {
  createAvatarUploadThrottle,
  createLogInThrottle,
  createPasswordCheckThrottle,
  createThrottle,
  createVerificationSendThrottle,
} from "../../../src/identity/services/throttle"

const MINUTE = 60 * 1000

const createClock = () => {
  let current = new Date("2026-01-01T00:00:00Z").getTime()
  return {
    now: () => new Date(current),
    advance: (milliseconds: number) => {
      current += milliseconds
    },
  }
}

describe("createThrottle", () => {
  test("blocks a key once it recorded the limit within the window", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 3, windowMs: 10 * MINUTE, now: clock.now })

    for (let index = 0; index < 3; index++) throttle.record("a")

    expect(throttle.isBlocked("a")).toBe(true)
  })

  test("does not block a key below the limit or another key", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 3, windowMs: 10 * MINUTE, now: clock.now })

    for (let index = 0; index < 3; index++) throttle.record("a")
    throttle.record("b")

    expect(throttle.isBlocked("b")).toBe(false)
  })

  test("slides: an old record leaves the window and unblocks the key", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, now: clock.now })
    throttle.record("a")
    clock.advance(6 * MINUTE)
    throttle.record("a")
    expect(throttle.isBlocked("a")).toBe(true)

    clock.advance(5 * MINUTE)

    expect(throttle.isBlocked("a")).toBe(false)
  })

  test("prunes expired keys when another key is recorded", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, now: clock.now })
    throttle.record("a")
    clock.advance(11 * MINUTE)

    throttle.record("b")

    expect(throttle.trackedKeys()).toEqual(["b"])
  })

  test("two throttles do not share state", () => {
    const clock = createClock()
    const first = createThrottle({ limit: 1, windowMs: 10 * MINUTE, now: clock.now })
    const second = createThrottle({ limit: 1, windowMs: 10 * MINUTE, now: clock.now })

    first.record("a")

    expect(second.isBlocked("a")).toBe(false)
  })
})

describe("createLogInThrottle", () => {
  const LIMIT = 5
  const build = () => {
    const clock = createClock()
    const throttle = createLogInThrottle({ limit: LIMIT, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE, now: clock.now })
    return { clock, throttle }
  }
  type LogInThrottle = ReturnType<typeof build>["throttle"]
  const failTimes = (throttle: LogInThrottle, count: number) => {
    for (let index = 0; index < count; index++) throttle.acquire("a")?.fail()
  }

  test("forget lifts a block and clears the failures of the key, leaving other keys alone", () => {
    const { throttle } = build()
    failTimes(throttle, LIMIT)
    throttle.acquire("b")?.fail()
    expect(throttle.acquire("a")).toBeUndefined()

    throttle.forget("a")

    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.trackedKeys()).toContain("b")
  })

  test("blocks the key after 5 failures", () => {
    const { throttle } = build()

    failTimes(throttle, 5)

    expect(throttle.acquire("a")).toBeUndefined()
  })

  test("does not block after 4 failures or another key", () => {
    const { throttle } = build()

    failTimes(throttle, 4)

    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.acquire("b")).toBeDefined()
  })

  test("cancelled and succeeded tickets never count as failures", () => {
    const { throttle } = build()

    for (let index = 0; index < 10; index++) throttle.acquire("a")?.cancel()
    for (let index = 0; index < 10; index++) throttle.acquire("a")?.succeed()

    expect(throttle.acquire("a")).toBeDefined()
  })

  test("refuses admission once failures plus in-flight tickets reach the limit", () => {
    const { throttle } = build()
    failTimes(throttle, 2)

    const admitted = [throttle.acquire("a"), throttle.acquire("a"), throttle.acquire("a")]

    expect(admitted.every((ticket) => ticket !== undefined)).toBe(true)
    expect(throttle.acquire("a")).toBeUndefined()
  })

  test("a settled ticket frees its in-flight slot", () => {
    const { throttle } = build()
    const tickets = Array.from({ length: LIMIT }, () => throttle.acquire("a"))
    expect(throttle.acquire("a")).toBeUndefined()

    tickets[0]?.cancel()

    expect(throttle.acquire("a")).toBeDefined()
  })

  test("a success clears the earlier failures", () => {
    const { throttle } = build()
    failTimes(throttle, 4)
    throttle.acquire("a")?.succeed()

    failTimes(throttle, 4)

    expect(throttle.acquire("a")).toBeDefined()
  })

  test("the block ends after its duration and counting starts clean", () => {
    const { clock, throttle } = build()
    failTimes(throttle, 5)

    clock.advance(14 * MINUTE)
    expect(throttle.acquire("a")).toBeUndefined()

    clock.advance(2 * MINUTE)
    failTimes(throttle, 4)
    expect(throttle.acquire("a")).toBeDefined()
  })

  test("failures older than the window no longer count", () => {
    const { clock, throttle } = build()
    failTimes(throttle, 4)

    clock.advance(16 * MINUTE)
    failTimes(throttle, 1)

    expect(throttle.acquire("a")).toBeDefined()
  })

  test("the block outlasts the failures that started it and ends after its duration", () => {
    const { clock, throttle } = build()
    for (const minute of [0, 3, 6, 9, 12]) {
      clock.advance((minute === 0 ? 0 : 3) * MINUTE)
      throttle.acquire("a")?.fail()
    }

    clock.advance(4 * MINUTE)
    expect(throttle.acquire("a")).toBeUndefined()

    clock.advance(11 * MINUTE)
    expect(throttle.acquire("a")).toBeDefined()
  })

  test("a failure that leaves the window while its ticket is in flight does not count", () => {
    const { clock, throttle } = build()
    failTimes(throttle, 4)
    clock.advance(14.9 * MINUTE)
    const ticket = throttle.acquire("a")
    clock.advance(0.2 * MINUTE)

    ticket?.fail()

    expect(throttle.acquire("a")).toBeDefined()
  })

  test("failing the same ticket twice counts one failure", () => {
    const { throttle } = build()
    const ticket = throttle.acquire("a")
    ticket?.fail()
    ticket?.fail()

    failTimes(throttle, 3)

    expect(throttle.acquire("a")).toBeDefined()
  })

  test("cancelling a ticket after it failed does not free a second in-flight slot", () => {
    const { throttle } = build()
    const ticket = throttle.acquire("a")
    ticket?.fail()
    ticket?.cancel()
    for (let index = 0; index < LIMIT - 1; index++) expect(throttle.acquire("a")).toBeDefined()

    expect(throttle.acquire("a")).toBeUndefined()
  })

  test("forgets keys with nothing left to remember", () => {
    const { clock, throttle } = build()
    throttle.acquire("a")?.fail()
    clock.advance(16 * MINUTE)

    throttle.acquire("b")?.cancel()

    expect(throttle.trackedKeys()).toEqual([])
  })

  describe("every settle order of 5 concurrent tickets", () => {
    type Outcome = "fail" | "succeed" | "cancel"
    const OUTCOMES: readonly Outcome[] = ["fail", "succeed", "cancel"]

    const permutations = <T>(items: readonly T[]): T[][] =>
      items.length <= 1
        ? [[...items]]
        : items.flatMap((item, index) =>
            permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]),
          )
    const outcomeMixes = (count: number): Outcome[][] =>
      count === 0 ? [[]] : outcomeMixes(count - 1).flatMap((rest) => OUTCOMES.map((outcome) => [outcome, ...rest]))

    // Independent oracle: the key is blocked iff, replaying the settles in order, some fail() brought the count of
    // failures since the last unblocked success to the limit.
    const expectBlocked = (earlierFailures: number, settles: readonly Outcome[]) => {
      let failures = earlierFailures
      let blocked = false
      for (const outcome of settles) {
        if (outcome === "fail") {
          failures += 1
          if (failures >= LIMIT) blocked = true
        } else if (outcome === "succeed" && !blocked) failures = 0
      }
      return blocked
    }

    test("blocks iff the limit of failures was reached with no unblocked success after them", () => {
      const orders = permutations([0, 1, 2, 3, 4])
      let checked = 0
      for (let earlier = 0; earlier <= 4; earlier++) {
        for (const mix of outcomeMixes(5)) {
          for (const order of orders) {
            const { throttle } = build()
            failTimes(throttle, earlier)
            const tickets = Array.from({ length: 5 - earlier }, () => throttle.acquire("a"))
            const admitted = tickets.length
            const settles: Outcome[] = []
            for (const position of order) {
              if (position >= admitted) continue
              const outcome = mix[position] ?? "cancel"
              tickets[position]?.[outcome]()
              settles.push(outcome)
            }

            const blocked = throttle.acquire("a") === undefined
            expect({ earlier, mix, order, blocked }).toEqual({ earlier, mix, order, blocked: expectBlocked(earlier, settles) })
            checked++
          }
        }
      }
      expect(checked).toBeGreaterThan(0)
    })
  })
})

describe("createVerificationSendThrottle", () => {
  const HOUR = 60 * MINUTE

  test("blocks an email after 5 sends within an hour and not another email", () => {
    const clock = createClock()
    const throttle = createVerificationSendThrottle(clock.now)

    for (let index = 0; index < 4; index++) throttle.record("ada@example.com")
    expect(throttle.isBlocked("ada@example.com")).toBe(false)
    throttle.record("ada@example.com")

    expect(throttle.isBlocked("ada@example.com")).toBe(true)
    expect(throttle.isBlocked("grace@example.com")).toBe(false)
  })

  test("lets an email send again once the hour has passed", () => {
    const clock = createClock()
    const throttle = createVerificationSendThrottle(clock.now)
    for (let index = 0; index < 5; index++) throttle.record("ada@example.com")

    clock.advance(HOUR - 1000)
    expect(throttle.isBlocked("ada@example.com")).toBe(true)
    clock.advance(2000)

    expect(throttle.isBlocked("ada@example.com")).toBe(false)
  })
})

describe("createPasswordCheckThrottle", () => {
  test("blocks a key after 5 failures in 15 minutes and lets it in once they are over", () => {
    const clock = createClock()
    const throttle = createPasswordCheckThrottle(clock.now)
    for (let index = 0; index < 5; index++) throttle.acquire("user")?.fail()

    expect(throttle.acquire("user")).toBeUndefined()
    expect(throttle.acquire("another")).toBeDefined()

    clock.advance(15 * MINUTE)

    expect(throttle.acquire("user")).toBeDefined()
  })

  test("a success does not count as a failure", () => {
    const throttle = createPasswordCheckThrottle(createClock().now)

    for (let index = 0; index < 10; index++) throttle.acquire("user")?.succeed()

    expect(throttle.acquire("user")).toBeDefined()
  })
})

describe("createAvatarUploadThrottle", () => {
  test("blocks a user after 10 requests in an hour and frees them when the hour passes", () => {
    const clock = createClock()
    const throttle = createAvatarUploadThrottle(clock.now)

    for (let index = 0; index < 10; index++) throttle.record("u")

    expect(throttle.isBlocked("u")).toBe(true)
    expect(throttle.isBlocked("other")).toBe(false)
    clock.advance(60 * MINUTE)
    expect(throttle.isBlocked("u")).toBe(false)
  })
})
