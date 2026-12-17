import { afterEach, describe, expect, test, vi } from "vitest"
import {
  defaultStart,
  formatDistance,
  formatDuration,
  fieldRules,
  kmToMeters,
  parseActivity,
  parseDuration,
  sportLabel,
  sports,
  toOffsetIso,
  validateDescription,
  validateDistance,
  validateDuration,
  validateName,
  validateSport,
  validateStart,
} from "../../src/services/activity-input"

const now = new Date(2026, 11, 17, 9, 30, 0)

afterEach(() => {
  vi.restoreAllMocks()
})

describe("validateName", () => {
  test("rejects an empty or blank name", () => {
    expect(validateName("")).toBe("name")
    expect(validateName("   ")).toBe("name")
  })

  test("accepts a name", () => {
    expect(validateName("Morning run")).toBeUndefined()
  })

  test("accepts 255 characters after trimming and rejects 256", () => {
    expect(validateName(` ${"a".repeat(255)} `)).toBeUndefined()
    expect(validateName("a".repeat(256))).toBe("nameLength")
  })
})

describe("validateDescription", () => {
  test("blank and up to 2000 characters after trimming are valid", () => {
    expect(validateDescription("")).toBeUndefined()
    expect(validateDescription(` ${"a".repeat(2000)} `)).toBeUndefined()
  })

  test("rejects 2001 characters", () => {
    expect(validateDescription("a".repeat(2001))).toBe("descriptionLength")
  })
})

describe("validateSport", () => {
  test("rejects a missing sport and an unknown one", () => {
    expect(validateSport("")).toBe("sport")
    expect(validateSport("Curling")).toBe("sport")
  })

  test("accepts each offered sport", () => {
    expect(sports).toEqual(["Run", "Ride", "Swim", "Walk", "Hike", "Workout", "WeightTraining", "Yoga"])
    for (const sport of sports) expect(validateSport(sport)).toBeUndefined()
  })
})

describe("validateStart", () => {
  test("rejects an empty start", () => {
    expect(validateStart("", now)).toBe("start")
  })

  test("rejects a start in the future", () => {
    expect(validateStart("2026-12-17T09:31", now)).toBe("startFuture")
    expect(validateStart("2027-01-05T09:30", now)).toBe("startFuture")
  })

  test("rejects a date the calendar does not have, instead of rolling it over", () => {
    expect(validateStart("2026-02-31T10:00", now)).toBe("start")
    expect(validateStart("2026-13-01T10:00", now)).toBe("start")
    expect(validateStart("2026-12-17T25:00", now)).toBe("start")
  })

  test("accepts now and the past", () => {
    expect(validateStart("2026-12-17T09:30", now)).toBeUndefined()
    expect(validateStart("2026-12-16T07:00", now)).toBeUndefined()
  })
})

describe("duration", () => {
  test("parses h:mm:ss into seconds", () => {
    expect(parseDuration("0:45:00")).toBe(2700)
    expect(parseDuration("1:02:03")).toBe(3723)
    expect(parseDuration(" 12:00:00 ")).toBe(43200)
  })

  test("returns undefined for anything else", () => {
    for (const text of ["", "45", "0:45", "0:60:00", "0:00:60", "a:bb:cc", "-1:00:00", "1.5:00:00"]) {
      expect(parseDuration(text)).toBeUndefined()
    }
  })

  test("formats seconds as h:mm:ss", () => {
    expect(formatDuration(2700)).toBe("0:45:00")
    expect(formatDuration(3723)).toBe("1:02:03")
    expect(formatDuration(0)).toBe("0:00:00")
    expect(formatDuration(100 * 3600 + 5)).toBe("100:00:05")
  })

  test("rejects a missing, malformed or zero duration", () => {
    expect(validateDuration("")).toBe("duration")
    expect(validateDuration("abc")).toBe("duration")
    expect(validateDuration("0:00:00")).toBe("duration")
  })

  test("accepts a positive duration", () => {
    expect(validateDuration("0:00:01")).toBeUndefined()
  })
})

describe("distance", () => {
  test("blank is valid, it is optional", () => {
    expect(validateDistance("")).toBeUndefined()
    expect(validateDistance("  ")).toBeUndefined()
  })

  test("zero and positive numbers are valid, with a dot or a comma", () => {
    expect(validateDistance("0")).toBeUndefined()
    expect(validateDistance("8.42")).toBeUndefined()
    expect(validateDistance("8,42")).toBeUndefined()
  })

  test("rejects a negative number and a non-number", () => {
    expect(validateDistance("-2")).toBe("distanceNegative")
    expect(validateDistance("far")).toBe("distance")
  })

  test("converts km to whole meters", () => {
    expect(kmToMeters("8.42")).toBe(8420)
    expect(kmToMeters("8,42")).toBe(8420)
    expect(kmToMeters("0.0005")).toBe(1)
  })

  test("formats meters as km with two decimals", () => {
    expect(formatDistance(8420)).toBe("8.42 km")
    expect(formatDistance(0)).toBe("0.00 km")
    expect(formatDistance(10000)).toBe("10.00 km")
  })
})

describe("start date", () => {
  test("defaults to the local wall clock of now, to the minute", () => {
    expect(defaultStart(new Date(2026, 0, 5, 7, 4, 59))).toBe("2026-01-05T07:04")
  })

  test("carries the User's own UTC offset, east of Greenwich", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-60)

    expect(toOffsetIso(new Date(2026, 11, 17, 7, 30))).toBe("2026-12-17T07:30:00+01:00")
  })

  test("carries the User's own UTC offset, west of Greenwich with a half hour", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(210)

    expect(toOffsetIso(new Date(2026, 11, 17, 7, 30))).toBe("2026-12-17T07:30:00-03:30")
  })

  test("writes +00:00 at UTC and keeps given seconds", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(0)

    expect(toOffsetIso(new Date(2026, 11, 17, 7, 30, 15))).toBe("2026-12-17T07:30:15+00:00")
  })
})

describe("sportLabel", () => {
  test("spaces a camel-case sport and keeps a simple or unknown one", () => {
    expect(sportLabel("WeightTraining")).toBe("Weight Training")
    expect(sportLabel("Run")).toBe("Run")
    expect(sportLabel("EBikeRide")).toBe("E Bike Ride")
  })
})

describe("fieldRules", () => {
  test("one rule per field, each reading the fields and the clock", () => {
    const fields = { name: "", sport: "", start: "", duration: "", distance: "-1", description: "a".repeat(2001) }

    expect(Object.keys(fieldRules)).toEqual(["name", "sport", "start", "duration", "distance", "description"])
    expect(fieldRules.name(fields, now)).toBe("name")
    expect(fieldRules.sport(fields, now)).toBe("sport")
    expect(fieldRules.start(fields, now)).toBe("start")
    expect(fieldRules.duration(fields, now)).toBe("duration")
    expect(fieldRules.distance(fields, now)).toBe("distanceNegative")
    expect(fieldRules.description(fields, now)).toBe("descriptionLength")
  })
})

describe("parseActivity", () => {
  const valid = {
    name: "  Morning run ",
    sport: "Run",
    start: "2026-12-17T07:30",
    duration: "0:44:10",
    distance: "8.42",
    description: " Easy pace. ",
  }

  test("returns the request: trimmed text, seconds, meters, offset start", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-60)

    expect(parseActivity(valid, now)).toEqual({
      request: {
        name: "Morning run",
        sportType: "Run",
        startDate: "2026-12-17T07:30:00+01:00",
        elapsedTime: 2650,
        distance: 8420,
        description: "Easy pace.",
      },
    })
  })

  test("leaves out a blank distance and a blank description", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(0)

    const result = parseActivity({ ...valid, distance: "", description: " " }, now)

    expect("request" in result).toBe(true)
    if ("request" in result) {
      expect(result.request).not.toHaveProperty("distance")
      expect(result.request).not.toHaveProperty("description")
    }
  })

  test("returns the error of every invalid field and no request", () => {
    const result = parseActivity({ name: "", sport: "Curling", start: "2027-01-05T09:30", duration: "0:00:00", distance: "far", description: "" }, now)

    expect(result).toEqual({ errors: { name: "name", sport: "sport", start: "startFuture", duration: "duration", distance: "distance" } })
  })

  test("returns the length errors for a too long name and description", () => {
    const result = parseActivity({ ...valid, name: "a".repeat(256), description: "a".repeat(2001) }, now)

    expect(result).toEqual({ errors: { name: "nameLength", description: "descriptionLength" } })
  })
})
