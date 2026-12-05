import { describe, expect, test } from "bun:test"

import {
  parseConfig,
  parseMailConfig,
  parseMailerConfig,
  parseMailjetConfig,
  parseMailjetCredentials,
  type MailTls,
} from "../../src/shared/config"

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

describe("parseMailerConfig", () => {
  const secret = "s3cr3t-value-do-not-leak"
  const valid = {
    NODE_ENV: "production",
    MAILJET_API_KEY: "the-key",
    MAILJET_API_SECRET: secret,
    MAIL_FROM: "Harness <no-reply@harness.app>",
    MAILJET_TEMPLATE_SIGNUP_CODE: "101",
    MAILJET_TEMPLATE_PASSWORD_RESET_CODE: "102",
    MAILJET_TEMPLATE_EMAIL_CHANGE_CODE: "103",
    MAILJET_TEMPLATE_PASSWORD_CHANGED: "104",
    MAILJET_TEMPLATE_EMAIL_CHANGED: "105",
    MAILJET_TEMPLATE_ACCOUNT_DELETED: "106",
  }

  test.each([[undefined], [""], ["development"]])("uses the console with NODE_ENV %p and no mail variable", (nodeEnv) => {
    expect(parseMailerConfig({ NODE_ENV: nodeEnv })).toEqual({ mode: "console" })
  })

  test("ignores the mail variables in console mode", () => {
    expect(parseMailerConfig({ ...valid, NODE_ENV: "development", MAIL_FROM: "garbage" })).toEqual({ mode: "console" })
  })

  test.each([["production"], ["test"], ["staging"]])("parses the Mailjet configuration with NODE_ENV %s", (nodeEnv) => {
    const config = parseMailerConfig({ ...valid, NODE_ENV: nodeEnv })

    expect(config).toEqual({
      mode: "mailjet",
      mailjet: {
        apiKey: "the-key",
        apiSecret: secret,
        from: { email: "no-reply@harness.app", name: "Harness" },
        templateIds: {
          "signup-code": 101,
          "password-reset-code": 102,
          "email-change-code": 103,
          "password-changed": 104,
          "email-changed": 105,
          "account-deleted": 106,
        },
      },
    })
  })

  test("parses a bare MAIL_FROM address with an empty name", () => {
    const config = parseMailjetConfig({ ...valid, MAIL_FROM: "no-reply@harness.app" })

    expect(config.from).toEqual({ email: "no-reply@harness.app", name: "" })
  })

  const invalid: ReadonlyArray<readonly [string, Record<string, string | undefined>]> = [
    ["MAILJET_API_KEY", { ...valid, MAILJET_API_KEY: undefined }],
    ["MAILJET_API_KEY", { ...valid, MAILJET_API_KEY: "" }],
    ["MAILJET_API_SECRET", { ...valid, MAILJET_API_SECRET: undefined }],
    ["MAILJET_API_SECRET", { ...valid, MAILJET_API_SECRET: "" }],
    ["MAIL_FROM", { ...valid, MAIL_FROM: undefined }],
    ["MAIL_FROM", { ...valid, MAIL_FROM: "" }],
    ["MAIL_FROM", { ...valid, MAIL_FROM: "not an address" }],
    ...[
      "MAILJET_TEMPLATE_SIGNUP_CODE",
      "MAILJET_TEMPLATE_PASSWORD_RESET_CODE",
      "MAILJET_TEMPLATE_EMAIL_CHANGE_CODE",
      "MAILJET_TEMPLATE_PASSWORD_CHANGED",
      "MAILJET_TEMPLATE_EMAIL_CHANGED",
      "MAILJET_TEMPLATE_ACCOUNT_DELETED",
    ].flatMap((name) =>
      [undefined, "", "abc", "0", "-3", "1.5", "12abc"].map(
        (value) => [name, { ...valid, [name]: value }] as const,
      ),
    ),
  ]

  test.each(invalid)("throws naming %s when it is missing or invalid", (name, env) => {
    expect(() => parseMailerConfig(env)).toThrow(`${name} is missing or invalid`)
    expect(() => parseMailerConfig(env)).toThrow("(see the README)")
  })

  test("never echoes the secret in an error", () => {
    for (const env of [{ ...valid, MAIL_FROM: "bad" }, { ...valid, MAILJET_TEMPLATE_SIGNUP_CODE: "x" }, { ...valid, MAILJET_API_KEY: "" }]) {
      try {
        parseMailerConfig(env)
        throw new Error("expected a throw")
      } catch (error) {
        expect(String(error)).not.toContain(secret)
      }
    }
  })

  test("parseMailjetCredentials reads only the key and secret", () => {
    expect(parseMailjetCredentials({ MAILJET_API_KEY: "k", MAILJET_API_SECRET: "s" })).toEqual({ apiKey: "k", apiSecret: "s" })
    expect(() => parseMailjetCredentials({ MAILJET_API_SECRET: "s" })).toThrow("MAILJET_API_KEY is missing or invalid")
    expect(() => parseMailjetCredentials({ MAILJET_API_KEY: "k" })).toThrow("MAILJET_API_SECRET is missing or invalid")
  })
})
