import { describe, expect, test } from "bun:test"

import { FutureToleranceMs, isTooFarInFuture, localStartDate, SportTypes } from "../../../src/strava/domain/strava-activity"

describe("SportTypes", () => {
  test("lists the eight sports of the form (D13)", () => {
    expect([...SportTypes]).toEqual(["Run", "Ride", "Swim", "Walk", "Hike", "Workout", "WeightTraining", "Yoga"])
  })
})

describe("localStartDate", () => {
  test.each([
    ["2026-01-01T10:30:00+02:00", "2026-01-01T10:30:00"],
    ["2026-01-01T10:30:00-05:30", "2026-01-01T10:30:00"],
    ["2026-01-01T10:30:00Z", "2026-01-01T10:30:00"],
    ["2026-01-01T10:30:15.123+09:00", "2026-01-01T10:30:15"],
    ["2026-01-01T23:59:00-11:00", "2026-01-01T23:59:00"],
  ])("keeps the wall-clock time of %s", (startDate, expected) => {
    expect(localStartDate(startDate)).toBe(expected)
  })

  test("pads a start without seconds", () => {
    expect(localStartDate("2026-01-01T10:30+02:00")).toBe("2026-01-01T10:30:00")
  })
})

describe("isTooFarInFuture", () => {
  const now = new Date("2026-01-01T12:00:00Z")

  test("tolerates 5 minutes of clock skew (D32)", () => {
    expect(FutureToleranceMs).toBe(5 * 60_000)
    expect(isTooFarInFuture("2026-01-01T12:05:00Z", now)).toBe(false)
  })

  test("refuses a start beyond the tolerance", () => {
    expect(isTooFarInFuture("2026-01-01T12:05:01Z", now)).toBe(true)
  })

  test("compares instants, not wall-clock times", () => {
    expect(isTooFarInFuture("2026-01-01T14:00:00+02:00", now)).toBe(false)
    expect(isTooFarInFuture("2026-01-01T14:10:00+02:00", now)).toBe(true)
  })

  test("accepts the past", () => {
    expect(isTooFarInFuture("2025-12-31T12:00:00Z", now)).toBe(false)
  })
})
