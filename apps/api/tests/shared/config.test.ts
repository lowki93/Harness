import { describe, expect, test } from "bun:test"

import { parseConfig } from "../../src/shared/config"

describe("parseConfig", () => {
  test("parses a valid DATABASE_URL", () => {
    const config = parseConfig({ DATABASE_URL: "postgres://harness:harness@localhost:5432/harness" })

    expect(config.databaseUrl).toBe("postgres://harness:harness@localhost:5432/harness")
  })

  test("throws naming DATABASE_URL when it is missing", () => {
    expect(() => parseConfig({})).toThrow("DATABASE_URL")
  })

  test("throws naming DATABASE_URL when it is not a URL", () => {
    expect(() => parseConfig({ DATABASE_URL: "not a url" })).toThrow("DATABASE_URL")
  })

  test("defaults COOKIE_SECURE to true", () => {
    const config = parseConfig({ DATABASE_URL: "postgres://harness:harness@localhost:5432/harness" })

    expect(config.cookieSecure).toBe(true)
  })

  test("turns cookieSecure off when COOKIE_SECURE is false", () => {
    const config = parseConfig({
      DATABASE_URL: "postgres://harness:harness@localhost:5432/harness",
      COOKIE_SECURE: "false",
    })

    expect(config.cookieSecure).toBe(false)
  })

  test("throws naming COOKIE_SECURE when it is neither true nor false", () => {
    expect(() =>
      parseConfig({ DATABASE_URL: "postgres://harness:harness@localhost:5432/harness", COOKIE_SECURE: "nope" }),
    ).toThrow("COOKIE_SECURE")
  })

  test("defaults SERVICE_REVISION to dev", () => {
    const config = parseConfig({ DATABASE_URL: "postgres://harness:harness@localhost:5432/harness" })

    expect(config.serviceRevision).toBe("dev")
  })

  test("reads SERVICE_REVISION and treats an empty value as unset", () => {
    const url = "postgres://harness:harness@localhost:5432/harness"

    expect(parseConfig({ DATABASE_URL: url, SERVICE_REVISION: "a1b2c3d" }).serviceRevision).toBe("a1b2c3d")
    expect(parseConfig({ DATABASE_URL: url, SERVICE_REVISION: "" }).serviceRevision).toBe("dev")
  })
})
