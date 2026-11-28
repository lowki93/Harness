import { describe, expect, test } from "bun:test"

import { createThrottle } from "../src/throttle"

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

  test("with a block duration, stays blocked for that long after the limit is reached", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    throttle.record("a")
    throttle.record("a")

    clock.advance(29 * MINUTE)
    expect(throttle.isBlocked("a")).toBe(true)

    clock.advance(2 * MINUTE)
    expect(throttle.isBlocked("a")).toBe(false)
  })

  test("starts from a clean count once a block has ended", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    throttle.record("a")
    throttle.record("a")
    clock.advance(31 * MINUTE)

    throttle.record("a")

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

  test("acquire counts each call at once and refuses once the limit started a block", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })

    const first = throttle.acquire("a")
    const second = throttle.acquire("a")
    const third = throttle.acquire("a")

    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(third).toBeUndefined()
    expect(throttle.isBlocked("a")).toBe(true)
  })

  test("releasing a ticket forgets the earlier hits when no block is active", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 3, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    throttle.acquire("a")
    const ticket = throttle.acquire("a")

    ticket?.release()

    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.acquire("a")).toBeUndefined()
  })

  test("releasing a ticket does not lift a block started by another ticket", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    const early = throttle.acquire("a")
    throttle.acquire("a")

    early?.release()

    expect(throttle.isBlocked("a")).toBe(true)
  })

  test("cancelling a ticket removes only its own hit", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 3, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    throttle.acquire("a")
    const ticket = throttle.acquire("a")

    ticket?.cancel()

    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.acquire("a")).toBeUndefined()
  })

  test("cancelling the ticket that started a block lifts it and keeps the earlier hits", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    throttle.acquire("a")
    const ticket = throttle.acquire("a")
    expect(throttle.isBlocked("a")).toBe(true)

    ticket?.cancel()

    expect(throttle.isBlocked("a")).toBe(false)
    expect(throttle.acquire("a")).toBeDefined()
    expect(throttle.isBlocked("a")).toBe(true)
  })

  test("cancelling a ticket does not lift a block that still rests on the limit of counted hits", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
    const early = throttle.acquire("a")
    throttle.acquire("a")
    throttle.record("a")

    early?.cancel()

    expect(throttle.isBlocked("a")).toBe(true)
  })
  describe("cancelling throwing attempts", () => {
    const blocking = () => {
      const clock = createClock()
      const throttle = createThrottle({ limit: 5, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE, now: clock.now })
      return { clock, throttle }
    }
    const acquireFive = (throttle: ReturnType<typeof createThrottle>) =>
      Array.from({ length: 5 }, () => throttle.acquire("a"))

    test("leaves no block and no hit when every concurrent ticket is cancelled in acquisition order", () => {
      const { throttle } = blocking()
      const tickets = acquireFive(throttle)

      for (const ticket of tickets) ticket?.cancel()

      expect(throttle.isBlocked("a")).toBe(false)
      expect(throttle.trackedKeys()).toEqual([])
    })

    test("leaves no block and no hit when every concurrent ticket is cancelled in reverse order", () => {
      const { throttle } = blocking()
      const tickets = acquireFive(throttle)

      for (const ticket of tickets.reverse()) ticket?.cancel()

      expect(throttle.isBlocked("a")).toBe(false)
      expect(throttle.trackedKeys()).toEqual([])
    })

    test("does not block when four of five concurrent tickets are cancelled and one real failure remains", () => {
      const { throttle } = blocking()
      const tickets = acquireFive(throttle)

      for (const ticket of tickets.slice(0, 4)) ticket?.cancel()

      expect(throttle.isBlocked("a")).toBe(false)
      expect(throttle.acquire("a")).toBeDefined()
    })

    test("removes exactly the cancelled hit, not the oldest one", () => {
      const clock = createClock()
      const throttle = createThrottle({ limit: 3, windowMs: 10 * MINUTE, blockMs: 30 * MINUTE, now: clock.now })
      throttle.acquire("a")
      clock.advance(4 * MINUTE)
      const middle = throttle.acquire("a")
      clock.advance(4 * MINUTE)
      throttle.acquire("a")

      middle?.cancel()
      clock.advance(2.5 * MINUTE)
      throttle.acquire("a")

      expect(throttle.isBlocked("a")).toBe(false)
    })
  })
})
