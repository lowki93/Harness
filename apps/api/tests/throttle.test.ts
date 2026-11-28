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

  test("reset forgets a key", () => {
    const clock = createClock()
    const throttle = createThrottle({ limit: 2, windowMs: 10 * MINUTE, now: clock.now })
    throttle.record("a")
    throttle.record("a")

    throttle.reset("a")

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
