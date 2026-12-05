import { afterEach, describe, expect, spyOn, test } from "bun:test"

import { configureLog, logError, logInfo } from "../../src/shared/log"

afterEach(() => {
  configureLog({ serviceRevision: "dev", environment: "development" })
})

describe("logError", () => {
  test("writes one JSON line with message, service, environment and error detail", () => {
    const logged = spyOn(console, "error").mockImplementation(() => {})

    logError("something_failed", new Error("boom"))

    expect(logged).toHaveBeenCalledTimes(1)
    const entry = JSON.parse(String(logged.mock.calls[0]?.[0]))
    expect(entry.message).toBe("something_failed")
    expect(entry.service_name).toBe("harness-api")
    expect(typeof entry.environment).toBe("string")
    expect(entry.level).toBe("error")
    expect(entry.error).toBe("boom")
    expect(entry.stack).toContain("boom")
    logged.mockRestore()
  })

  test("stringifies non-Error values without a stack", () => {
    const logged = spyOn(console, "error").mockImplementation(() => {})

    logError("something_failed", "plain")

    const entry = JSON.parse(String(logged.mock.calls[0]?.[0]))
    expect(entry.error).toBe("plain")
    expect(entry.stack).toBeUndefined()
    logged.mockRestore()
  })

  test("adds caller fields while reserved keys still win", () => {
    const logged = spyOn(console, "error").mockImplementation(() => {})

    logError("something_failed", "plain", { reason: "rejected", message: "x", level: "x", service_name: "x" })

    const entry = JSON.parse(String(logged.mock.calls[0]?.[0]))
    expect(entry.reason).toBe("rejected")
    expect(entry.level).toBe("error")
    expect(entry.message).toBe("something_failed")
    expect(entry.service_name).toBe("harness-api")
    logged.mockRestore()
  })
})

describe("logInfo", () => {
  test("writes one info-level JSON line with message, service, environment and fields", () => {
    const logged = spyOn(console, "info").mockImplementation(() => {})

    logInfo("auth_log_out", { user_id: "abc" })

    expect(logged).toHaveBeenCalledTimes(1)
    const entry = JSON.parse(String(logged.mock.calls[0]?.[0]))
    expect(entry.message).toBe("auth_log_out")
    expect(entry.level).toBe("info")
    expect(entry.service_name).toBe("harness-api")
    expect(typeof entry.environment).toBe("string")
    expect(entry.user_id).toBe("abc")
    logged.mockRestore()
  })
})

describe("service_revision", () => {
  test("defaults to dev on info and error lines", () => {
    const out = spyOn(console, "info").mockImplementation(() => {})
    const err = spyOn(console, "error").mockImplementation(() => {})

    logInfo("auth_log_out")
    logError("something_failed", new Error("boom"))

    expect(JSON.parse(String(out.mock.calls[0]?.[0])).service_revision).toBe("dev")
    expect(JSON.parse(String(err.mock.calls[0]?.[0])).service_revision).toBe("dev")
    out.mockRestore()
    err.mockRestore()
  })

  test("uses the revision given to configureLog", () => {
    const out = spyOn(console, "info").mockImplementation(() => {})
    const err = spyOn(console, "error").mockImplementation(() => {})
    configureLog({ serviceRevision: "a1b2c3d", environment: "development" })

    logInfo("auth_log_out")
    logError("something_failed", "plain")

    expect(JSON.parse(String(out.mock.calls[0]?.[0])).service_revision).toBe("a1b2c3d")
    expect(JSON.parse(String(err.mock.calls[0]?.[0])).service_revision).toBe("a1b2c3d")
    out.mockRestore()
    err.mockRestore()
  })

  test("caller fields cannot overwrite reserved keys", () => {
    const out = spyOn(console, "info").mockImplementation(() => {})
    configureLog({ serviceRevision: "a1b2c3d", environment: "development" })

    logInfo("auth_log_out", { message: "x", level: "x", service_name: "x", service_revision: "x", environment: "x", user_id: "abc" })

    const entry = JSON.parse(String(out.mock.calls[0]?.[0]))
    expect(entry.message).toBe("auth_log_out")
    expect(entry.level).toBe("info")
    expect(entry.service_name).toBe("harness-api")
    expect(entry.service_revision).toBe("a1b2c3d")
    expect(entry.environment).not.toBe("x")
    expect(entry.user_id).toBe("abc")
    out.mockRestore()
  })
})

describe("environment", () => {
  test("defaults to development", () => {
    const out = spyOn(console, "info").mockImplementation(() => {})

    logInfo("auth_log_out")

    expect(JSON.parse(String(out.mock.calls[0]?.[0])).environment).toBe("development")
    out.mockRestore()
  })

  test("uses the environment given to configureLog on info and error lines", () => {
    const out = spyOn(console, "info").mockImplementation(() => {})
    const err = spyOn(console, "error").mockImplementation(() => {})
    configureLog({ serviceRevision: "dev", environment: "staging" })

    logInfo("auth_log_out")
    logError("something_failed", "plain")

    expect(JSON.parse(String(out.mock.calls[0]?.[0])).environment).toBe("staging")
    expect(JSON.parse(String(err.mock.calls[0]?.[0])).environment).toBe("staging")
    out.mockRestore()
    err.mockRestore()
  })
})
