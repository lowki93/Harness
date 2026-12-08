import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { bunClientAddress } from "../../../src/shared/bun-client-address"
import { ErrorResponse } from "../../../src/shared/errors"
import { SignUpRequest, VerificationRequiredResponse } from "../../../src/identity/routes/auth-routes"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson, signUpVerified } from "../services/support"

const now = new Date("2026-01-01T00:00:00Z")
const buildApp = (cookieSecure = true) => {
  const recording = createRecordingMailer()
  const { mailer, sent } = recording
  const repositories = createInMemoryRepositories()
  const app = createApp({ checkDatabase: async () => {}, ...repositories, mailer, now: () => now, appBaseUrl: "https://harness.example.com", cookieSecure, clientAddress: () => "unknown" })
  return Object.assign(app, { sent, repositories, recording })
}

const post = (app: ReturnType<typeof buildApp>, body: unknown) =>
  app.request("/v1/auth/sign-up", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/auth/sign-up", () => {
  test("returns 201 with a verification token and the normalised email, and opens no session", async () => {
    const app = buildApp()

    const response = await post(app, { email: "  Ada@Example.COM ", password: "correct horse" })

    expect(response.status).toBe(201)
    const body = VerificationRequiredResponse.parse(await response.json())
    expect(body.email).toBe("ada@example.com")
    expect(body.verificationToken.length).toBeGreaterThan(20)
    expect(Object.keys(body).sort()).toEqual(["email", "verificationToken"])
    expect(response.headers.get("set-cookie")).toBeNull()
  })

  test("creates the user unverified", async () => {
    const app = buildApp()

    await post(app, { email: "ada@example.com", password: "correct horse" })

    expect((await app.repositories.userRepository.findByEmail("ada@example.com"))?.verified).toBe(false)
  })

  test("sends exactly one email to the address", async () => {
    const app = buildApp()

    await post(app, { email: "Ada@Example.COM", password: "correct horse" })

    expect(app.sent.map((message) => message.to)).toEqual(["ada@example.com"])
  })

  test("sends the signup-code template with the 6-digit code and the lifetime", async () => {
    const app = buildApp()

    await post(app, { email: "ada@example.com", password: "correct horse" })

    const message = app.sent[0]
    expect(message?.template).toBe("signup-code")
    const code = codeFrom(message)
    expect(code).toMatch(/^\d{6}$/)
    expect(message?.variables).toEqual({ code, expiresInMinutes: "15", link: `https://harness.example.com/code-link/verify#${code}` })
  })

  test("returns 409 email_taken for a verified email in any case", async () => {
    const app = buildApp()
    await signUpVerified(app, app.recording)

    const response = await post(app, { email: "ADA@example.com", password: "another one1" })

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "email_taken" })
  })

  test("signing up again with an unverified email keeps the user id: the new password logs in, the old one does not", async () => {
    const app = buildApp()
    await post(app, { email: "ada@example.com", password: "correct horse" })
    const before = await app.repositories.userRepository.findByEmail("ada@example.com")

    const response = await post(app, { email: "ada@example.com", password: "another one1" })

    expect(response.status).toBe(201)
    expect((await app.repositories.userRepository.findByEmail("ada@example.com"))?.id).toBe(before?.id)
    const logIn = (password: string) => postJson(app, "/v1/auth/log-in", { email: "ada@example.com", password })
    expect((await logIn("another one1")).status).toBe(202)
    expect((await logIn("correct horse")).status).toBe(401)
  })

  test("signing up again voids the earlier token and code", async () => {
    const app = buildApp()
    const first = VerificationRequiredResponse.parse(
      await (await post(app, { email: "ada@example.com", password: "correct horse" })).json(),
    )
    const firstCode = codeFrom(app.sent[0])
    const second = VerificationRequiredResponse.parse(
      await (await post(app, { email: "ada@example.com", password: "another one1" })).json(),
    )

    const oldToken = await postJson(app, "/v1/auth/verify", { verificationToken: first.verificationToken, code: firstCode })
    const oldCode = await postJson(app, "/v1/auth/verify", {
      verificationToken: second.verificationToken,
      code: firstCode === codeFrom(app.sent[1]) ? "000000" : firstCode,
    })

    expect(oldToken.status).toBe(401)
    expect(oldCode.status).toBe(400)
    expect(ErrorResponse.parse(await oldCode.json())).toEqual({ code: "incorrect_code" })
  })

  const invalidBodies: ReadonlyArray<readonly [string, unknown]> = [
    ["a malformed email", { email: "not-an-email", password: "correct horse" }],
    ["a password under 8 characters", { email: "ada@example.com", password: "short" }],
    ["a password over 128 characters", { email: "ada@example.com", password: "x".repeat(129) }],
    ["a missing field", { email: "ada@example.com" }],
  ]
  for (const [name, body] of invalidBodies) {
    test(`returns 400 invalid_input for ${name}`, async () => {
      const response = await post(buildApp(), body)

      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    })
  }

  test("returns 400 invalid_input for a body that is not JSON", async () => {
    const response = await buildApp().request("/v1/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{nope",
    })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
  })

  test("exports a schema that accepts a valid request", () => {
    expect(SignUpRequest.parse({ email: " A@B.co ", password: "12345678" }).email).toBe("a@b.co")
  })
})

describe("POST /v1/auth/sign-up throttling", () => {
  const HOUR = 60 * 60 * 1000
  let current = new Date("2026-01-01T00:00:00Z").getTime()
  beforeEach(() => {
    current = new Date("2026-01-01T00:00:00Z").getTime()
  })
  const buildClockedApp = () =>
    createApp({
      checkDatabase: async () => {},
      ...createInMemoryRepositories(),
      mailer: createRecordingMailer().mailer,
      now: () => new Date(current),
      appBaseUrl: "https://harness.example.com",
      cookieSecure: true,
      clientAddress: bunClientAddress,
    })
  type ClockedApp = ReturnType<typeof buildClockedApp>

  const fromIp = (address: string) => ({
    requestIP: () => ({ address, family: "IPv4", port: 5000 }),
  })
  const signUpAs = (app: ClockedApp, index: number, ip: string, headers: Record<string, string> = {}) =>
    app.request(
      "/v1/auth/sign-up",
      {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ email: `user${index}@example.com`, password: "correct horse" }),
      },
      fromIp(ip),
    )
  const signUpTimes = async (app: ClockedApp, count: number, ip: string) => {
    for (let index = 0; index < count; index++) {
      const response = await signUpAs(app, index, ip)
      expect(response.status).toBe(201)
    }
  }

  test("accepts 10 sign-ups from one connection IP within an hour and returns 429 too_many_attempts on the 11th", async () => {
    const app = buildClockedApp()
    await signUpTimes(app, 10, "203.0.113.7")

    const response = await signUpAs(app, 10, "203.0.113.7")

    expect(response.status).toBe(429)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "too_many_attempts" })
  })

  test("ignores X-Forwarded-For when keying the throttle", async () => {
    const app = buildClockedApp()
    await signUpTimes(app, 10, "203.0.113.7")

    const response = await signUpAs(app, 10, "203.0.113.7", { "x-forwarded-for": "198.51.100.99" })

    expect(response.status).toBe(429)
  })

  test("does not throttle another connection IP", async () => {
    const app = buildClockedApp()
    await signUpTimes(app, 10, "203.0.113.7")

    const response = await signUpAs(app, 10, "203.0.113.8")

    expect(response.status).toBe(201)
  })

  test("accepts sign-ups again once the hour has passed", async () => {
    const app = buildClockedApp()
    await signUpTimes(app, 10, "203.0.113.7")

    current += HOUR + 1000
    const response = await signUpAs(app, 10, "203.0.113.7")

    expect(response.status).toBe(201)
  })

  test("does not share sign-up counts between app instances", async () => {
    const first = buildClockedApp()
    const second = buildClockedApp()
    await signUpTimes(first, 10, "203.0.113.7")

    const response = await signUpAs(second, 0, "203.0.113.7")

    expect(response.status).toBe(201)
  })

  test("logs the throttle hit as auth_throttled without the email", async () => {
    const app = buildClockedApp()
    await signUpTimes(app, 10, "203.0.113.7")
    logged.mockClear()

    await signUpAs(app, 10, "203.0.113.7")

    const lines = logged.mock.calls.map((call) => String(call[0]))
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ message: "auth_throttled", action: "sign_up" })
    expect(lines.join("\n")).not.toContain("user10@example.com")
  })
})

describe("POST /v1/auth/sign-up with a body that is not JSON", () => {
  const nonJsonBodies: ReadonlyArray<readonly [string, string, string]> = [
    ["text/plain", "text/plain", "email=ada@example.com"],
    ["a form", "application/x-www-form-urlencoded", "email=ada%40example.com&password=correct+horse"],
  ]
  for (const [name, contentType, body] of nonJsonBodies) {
    test(`returns 400 invalid_input for ${name} without an error log`, async () => {
      const failed = spyOn(console, "error").mockImplementation(() => {})

      const response = await buildApp().request("/v1/auth/sign-up", {
        method: "POST",
        headers: { "content-type": contentType },
        body,
      })

      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
      expect(failed).not.toHaveBeenCalled()
      failed.mockRestore()
    })
  }
})
