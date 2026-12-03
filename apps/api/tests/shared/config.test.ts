import { describe, expect, test } from "bun:test"

import { parseConfig, parseMailConfig, type MailTls } from "../../src/shared/config"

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

describe("parseMailConfig", () => {
  const valid = { SMTP_HOST: "in-v3.mailjet.com", SMTP_PORT: "587", SMTP_FROM: "Harness <no-reply@harness.local>" }

  test("parses host, port and from", () => {
    const config = parseMailConfig(valid)

    expect(config.host).toBe("in-v3.mailjet.com")
    expect(config.port).toBe(587)
    expect(config.from).toBe("Harness <no-reply@harness.local>")
  })

  test.each([
    ["SMTP_HOST", { ...valid, SMTP_HOST: undefined }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "" }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "smtp://in-v3.mailjet.com" }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "mail example.com" }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: " localhost" }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "localhost " }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "mail.example.com/path" }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "mail.example.com:587" }],
    ["SMTP_HOST", { ...valid, SMTP_HOST: "-bad.example.com" }],
    ["SMTP_PORT", { ...valid, SMTP_PORT: undefined }],
    ["SMTP_PORT", { ...valid, SMTP_PORT: "abc" }],
    ["SMTP_PORT", { ...valid, SMTP_PORT: "0" }],
    ["SMTP_PORT", { ...valid, SMTP_PORT: "65536" }],
    ["SMTP_PORT", { ...valid, SMTP_PORT: "25.5" }],
    ["SMTP_FROM", { ...valid, SMTP_FROM: undefined }],
    ["SMTP_FROM", { ...valid, SMTP_FROM: "" }],
    ["SMTP_FROM", { ...valid, SMTP_FROM: "not an address" }],
  ])("throws naming %s when it is missing or invalid", (name, env) => {
    expect(() => parseMailConfig(env)).toThrow(name)
  })

  test("leaves auth undefined when neither credential is set", () => {
    expect(parseMailConfig(valid).auth).toBeUndefined()
  })

  test("fills auth when both credentials are set", () => {
    const config = parseMailConfig({ ...valid, SMTP_USER: "key", SMTP_PASSWORD: "secret" })

    expect(config.auth).toEqual({ user: "key", pass: "secret" })
  })

  test("throws naming SMTP_PASSWORD when only SMTP_USER is set", () => {
    expect(() => parseMailConfig({ ...valid, SMTP_USER: "key" })).toThrow("SMTP_PASSWORD")
  })

  test("throws naming SMTP_USER when only SMTP_PASSWORD is set", () => {
    expect(() => parseMailConfig({ ...valid, SMTP_PASSWORD: "secret" })).toThrow("SMTP_USER")
  })

  test.each<[string, string, MailTls]>([
    ["in-v3.mailjet.com", "465", "implicit"],
    ["localhost", "465", "implicit"],
    ["localhost", "1025", "none"],
    ["127.0.0.1", "25", "none"],
    ["::1", "1025", "none"],
    ["in-v3.mailjet.com", "587", "required"],
    ["mail.example.com", "25", "required"],
    ["smtp-relay.brevo.com", "587", "required"],
  ])("derives the TLS mode for %s:%s as %s", (host, port, tls) => {
    expect(parseMailConfig({ ...valid, SMTP_HOST: host, SMTP_PORT: port }).tls).toBe(tls)
  })

  test("parses the .env.development values to the Mailpit config", () => {
    const config = parseMailConfig({
      SMTP_HOST: "localhost",
      SMTP_PORT: "1025",
      SMTP_FROM: "Harness <no-reply@harness.local>",
    })

    expect(config).toEqual({
      host: "localhost",
      port: 1025,
      from: "Harness <no-reply@harness.local>",
      auth: undefined,
      tls: "none",
    })
  })
})
