import { describe, expect, test } from "bun:test"

import {
  parseAppBaseUrl,
  parseAvatarStorageConfig,
  parseConfig,
  parseDocsAccess,
  parseMailerConfig,
  parseMailjetConfig,
  parseMailjetCredentials,
  parsePushConfig,
  parseStravaConfig,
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
          "new-sign-in": 8628237,
          "device-logged-out": 8628238,
          "second-factor-code": 8651061,
          "passkey-added": 8651062,
          "passkey-removed": 8651063,
          "backup-code-sign-in": 8651064,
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

describe("parseAvatarStorageConfig", () => {
  const secret = "r2-secret-never-logged"
  const valid = {
    R2_ACCOUNT_ID: "acct123",
    R2_ACCESS_KEY_ID: "AKID",
    R2_SECRET_ACCESS_KEY: secret,
    R2_BUCKET: "avatars",
    AVATAR_PUBLIC_BASE_URL: "https://media.example.com/",
  }
  const without = (name: keyof typeof valid) => ({ ...valid, [name]: undefined })

  test("reads the five variables and strips the trailing slash of the public base URL", () => {
    expect(parseAvatarStorageConfig({ NODE_ENV: "staging", ...valid })).toEqual({
      mode: "r2",
      r2: {
        accountId: "acct123",
        accessKeyId: "AKID",
        secretAccessKey: secret,
        bucket: "avatars",
        publicBaseUrl: "https://media.example.com",
      },
    })
  })

  test("outside development a missing variable fails startup and names it", () => {
    for (const name of Object.keys(valid) as (keyof typeof valid)[]) {
      expect(() => parseAvatarStorageConfig({ NODE_ENV: "staging", ...without(name) })).toThrow(`${name} is missing or invalid`)
    }
  })

  test("outside development no variable at all still fails startup", () => {
    expect(() => parseAvatarStorageConfig({ NODE_ENV: "staging" })).toThrow("R2_ACCOUNT_ID is missing or invalid")
    expect(() => parseAvatarStorageConfig({})).toThrow("R2_ACCOUNT_ID is missing or invalid")
  })

  test("outside development an empty variable fails startup", () => {
    expect(() => parseAvatarStorageConfig({ NODE_ENV: "staging", ...valid, R2_BUCKET: "" })).toThrow("R2_BUCKET is missing or invalid")
  })

  test("refuses a public base URL that is not an http(s) URL", () => {
    for (const value of ["media.example.com", "ftp://media.example.com", "not a url"]) {
      expect(() => parseAvatarStorageConfig({ NODE_ENV: "staging", ...valid, AVATAR_PUBLIC_BASE_URL: value })).toThrow(
        "AVATAR_PUBLIC_BASE_URL is missing or invalid",
      )
    }
  })

  test("never puts a value in the error", () => {
    try {
      parseAvatarStorageConfig({ NODE_ENV: "staging", ...valid, AVATAR_PUBLIC_BASE_URL: "nope" })
      throw new Error("expected a throw")
    } catch (error) {
      expect(String(error)).not.toContain(secret)
      expect(String(error)).not.toContain("nope")
    }
  })

  test("in development with every variable absent, storage is unavailable", () => {
    expect(parseAvatarStorageConfig({ NODE_ENV: "development" })).toEqual({ mode: "unavailable" })
    expect(parseAvatarStorageConfig({ NODE_ENV: "development", R2_BUCKET: "" })).toEqual({ mode: "unavailable" })
  })

  test("in development a partly set configuration fails fast", () => {
    expect(() => parseAvatarStorageConfig({ NODE_ENV: "development", R2_BUCKET: "avatars" })).toThrow(
      "R2_ACCOUNT_ID is missing or invalid",
    )
    expect(() => parseAvatarStorageConfig({ NODE_ENV: "development", ...without("AVATAR_PUBLIC_BASE_URL") })).toThrow(
      "AVATAR_PUBLIC_BASE_URL is missing or invalid",
    )
  })

  test("in development a full configuration uses R2", () => {
    expect(parseAvatarStorageConfig({ NODE_ENV: "development", ...valid }).mode).toBe("r2")
  })
})

describe("parseAppBaseUrl", () => {
  test("accepts an http(s) origin and drops trailing slashes", () => {
    expect(parseAppBaseUrl({ NODE_ENV: "staging", APP_BASE_URL: "https://harness.example.com/" })).toBe("https://harness.example.com")
  })

  test("outside development a missing, empty or invalid value fails naming the variable", () => {
    for (const env of [{ NODE_ENV: "staging" }, {}, { NODE_ENV: "staging", APP_BASE_URL: "" }, { NODE_ENV: "staging", APP_BASE_URL: "nope" }]) {
      expect(() => parseAppBaseUrl(env)).toThrow("APP_BASE_URL is missing or invalid")
    }
  })

  test("development defaults to the local web dev server and keeps an explicit value", () => {
    expect(parseAppBaseUrl({ NODE_ENV: "development" })).toBe("http://localhost:5173")
    expect(parseAppBaseUrl({ NODE_ENV: "development", APP_BASE_URL: "" })).toBe("http://localhost:5173")
    expect(parseAppBaseUrl({ NODE_ENV: "development", APP_BASE_URL: "http://localhost:3000" })).toBe("http://localhost:3000")
  })
})

describe("parsePushConfig", () => {
  const complete = {
    FCM_PROJECT_ID: "harness-test",
    FCM_CLIENT_EMAIL: "sender@harness-test.iam.gserviceaccount.com",
    FCM_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
  }

  test("all three variables select the FCM sender", () => {
    expect(parsePushConfig(complete)).toEqual({
      mode: "fcm",
      fcm: { projectId: "harness-test", clientEmail: complete.FCM_CLIENT_EMAIL, privateKey: complete.FCM_PRIVATE_KEY },
    })
  })

  test("any missing or empty variable disables push in every environment and names what is missing, never a value", () => {
    for (const environment of [undefined, "development", "staging", "production"]) {
      for (const name of Object.keys(complete)) {
        for (const value of [undefined, ""]) {
          const env = { ...complete, ...(environment === undefined ? {} : { NODE_ENV: environment }), [name]: value }

          expect(parsePushConfig(env)).toEqual({ mode: "disabled", missing: [name] })
        }
      }
    }
  })

  test("a whitespace-only variable counts as unset", () => {
    for (const name of Object.keys(complete)) {
      expect(parsePushConfig({ ...complete, [name]: "  \n\t " })).toEqual({ mode: "disabled", missing: [name] })
    }
  })

  test("with nothing set every variable is listed as missing", () => {
    expect(parsePushConfig({})).toEqual({ mode: "disabled", missing: ["FCM_PROJECT_ID", "FCM_CLIENT_EMAIL", "FCM_PRIVATE_KEY"] })
  })
})

describe("parseStravaConfig", () => {
  const key = Buffer.alloc(32, 7).toString("base64")
  const complete = { STRAVA_CLIENT_ID: "12345", STRAVA_CLIENT_SECRET: "client-secret", STRAVA_TOKEN_KEY: key }

  test("all three variables enable Strava", () => {
    expect(parseStravaConfig(complete)).toEqual({ mode: "strava", clientId: "12345", clientSecret: "client-secret", tokenKey: key })
  })

  test("a padded client id or secret is trimmed", () => {
    expect(parseStravaConfig({ ...complete, STRAVA_CLIENT_ID: " 12345\n", STRAVA_CLIENT_SECRET: "\tclient-secret " })).toEqual({
      mode: "strava",
      clientId: "12345",
      clientSecret: "client-secret",
      tokenKey: key,
    })
  })

  test("any missing, empty or blank variable disables Strava and names it, never a value", () => {
    for (const name of Object.keys(complete)) {
      for (const value of [undefined, "", "  \n\t "]) {
        expect(parseStravaConfig({ ...complete, [name]: value })).toEqual({ mode: "disabled", missing: [name] })
      }
    }
  })

  test("with nothing set every variable is listed as missing", () => {
    expect(parseStravaConfig({})).toEqual({
      mode: "disabled",
      missing: ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "STRAVA_TOKEN_KEY"],
    })
  })

  test("a key that is not 32 bytes of base64 disables Strava and never throws", () => {
    const wrong = [Buffer.alloc(16, 1).toString("base64"), Buffer.alloc(33, 1).toString("base64"), "not base64 !!", "short"]
    for (const value of wrong) {
      expect(parseStravaConfig({ ...complete, STRAVA_TOKEN_KEY: value })).toEqual({ mode: "disabled", missing: ["STRAVA_TOKEN_KEY"] })
    }
  })
})
