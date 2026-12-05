import { describe, expect, test } from "bun:test"

import {
  parseConfig,
  parseDocsAccess,
  parseMailerConfig,
  parseMailjetConfig,
  parseMailjetCredentials,
} from "../../src/shared/config"

describe("parseConfig", () => {
  test("parses a valid DATABASE_URL", () => {
    const config = parseConfig({ DATABASE_URL: "postgres://harness:harness@localhost:5432/harness" })

    expect(config.databaseUrl).toBe("postgres://harness:harness@localhost:5432/harness")
  })

  test("reads the environment from NODE_ENV and defaults to development", () => {
    const url = "postgres://harness:harness@localhost:5432/harness"

    expect(parseConfig({ DATABASE_URL: url, NODE_ENV: "staging" }).environment).toBe("staging")
    expect(parseConfig({ DATABASE_URL: url }).environment).toBe("development")
    expect(parseConfig({ DATABASE_URL: url, NODE_ENV: "" }).environment).toBe("development")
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

describe("parseMailerConfig", () => {
  const secret = "s3cr3t-value-do-not-leak"
  const valid = {
    NODE_ENV: "production",
    MAILJET_API_KEY: "the-key",
    MAILJET_API_SECRET: secret,
    MAIL_FROM: "Harness <no-reply@harness.app>",
  }

  test("uses the console with NODE_ENV development and no mail variable", () => {
    expect(parseMailerConfig({ NODE_ENV: "development" })).toEqual({ mode: "console" })
  })

  test.each([[undefined], [""]])("requires the Mailjet variables with NODE_ENV %p", (nodeEnv) => {
    expect(() => parseMailerConfig({ NODE_ENV: nodeEnv })).toThrow("MAILJET_API_KEY")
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
          "signup-code": 8596321,
          "password-reset-code": 8596322,
          "email-change-code": 8596323,
          "password-changed": 8596324,
          "email-changed": 8596325,
          "account-deleted": 8596326,
        },
      },
    })
  })

  test("ignores any MAILJET_TEMPLATE_* variable: the ids are constants", () => {
    const config = parseMailjetConfig({ ...valid, MAILJET_TEMPLATE_SIGNUP_CODE: "1" })

    expect(config.templateIds["signup-code"]).toBe(8596321)
  })

  test("names a bare MAIL_FROM address Harness", () => {
    const config = parseMailjetConfig({ ...valid, MAIL_FROM: "no-reply@harness.app" })

    expect(config.from).toEqual({ email: "no-reply@harness.app", name: "Harness" })
  })

  test("keeps the name of a named MAIL_FROM", () => {
    const config = parseMailjetConfig({ ...valid, MAIL_FROM: "Harness Staging <no-reply@harness.app>" })

    expect(config.from).toEqual({ email: "no-reply@harness.app", name: "Harness Staging" })
  })

  test("names a MAIL_FROM with a blank name Harness", () => {
    const config = parseMailjetConfig({ ...valid, MAIL_FROM: " <no-reply@harness.app>" })

    expect(config.from).toEqual({ email: "no-reply@harness.app", name: "Harness" })
  })

  const invalid: ReadonlyArray<readonly [string, Record<string, string | undefined>]> = [
    ["MAILJET_API_KEY", { ...valid, MAILJET_API_KEY: undefined }],
    ["MAILJET_API_KEY", { ...valid, MAILJET_API_KEY: "" }],
    ["MAILJET_API_SECRET", { ...valid, MAILJET_API_SECRET: undefined }],
    ["MAILJET_API_SECRET", { ...valid, MAILJET_API_SECRET: "" }],
    ["MAIL_FROM", { ...valid, MAIL_FROM: undefined }],
    ["MAIL_FROM", { ...valid, MAIL_FROM: "" }],
    ["MAIL_FROM", { ...valid, MAIL_FROM: "not an address" }],
  ]

  test.each(invalid)("throws naming %s when it is missing or invalid", (name, env) => {
    expect(() => parseMailerConfig(env)).toThrow(`${name} is missing or invalid`)
    expect(() => parseMailerConfig(env)).toThrow("(see the README)")
  })

  test("never echoes the secret in an error", () => {
    for (const env of [{ ...valid, MAIL_FROM: "bad" }, { ...valid, MAILJET_API_KEY: "" }]) {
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

describe("parseDocsAccess", () => {
  const password = "a-long-docs-password"

  test("leaves the docs open in development", () => {
    expect(parseDocsAccess({ NODE_ENV: "development", DOCS_PASSWORD: password })).toEqual({ mode: "open" })
  })

  test("guards the docs with the password outside development", () => {
    expect(parseDocsAccess({ NODE_ENV: "staging", DOCS_PASSWORD: password })).toEqual({ mode: "password", password })
  })

  test("turns the docs off outside development when no password is set", () => {
    expect(parseDocsAccess({ NODE_ENV: "staging" })).toEqual({ mode: "off" })
    expect(parseDocsAccess({ NODE_ENV: "staging", DOCS_PASSWORD: "" })).toEqual({ mode: "off" })
    expect(parseDocsAccess({})).toEqual({ mode: "off" })
  })

  test("refuses a password shorter than 16 characters without echoing it", () => {
    const parse = () => parseDocsAccess({ NODE_ENV: "staging", DOCS_PASSWORD: "short-secret" })
    expect(parse).toThrow("DOCS_PASSWORD is missing or invalid")
    expect(parse).not.toThrow("short-secret")
  })
})
