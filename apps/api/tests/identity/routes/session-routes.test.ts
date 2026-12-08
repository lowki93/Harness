import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { ErrorResponse } from "../../../src/shared/errors"
import { SessionResponse, VerificationRequiredResponse } from "../../../src/identity/routes/auth-routes"
import { CurrentUserResponse } from "../../../src/identity/routes/user-routes"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, signUpVerified } from "../services/support"

const DAY = 24 * 60 * 60 * 1000

const buildApp = () => {
  const recording = createRecordingMailer()
  const app = createApp({
    checkDatabase: async () => {},
    ...createInMemoryRepositories(),
    mailer: recording.mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return Object.assign(app, { recording })
}
type App = ReturnType<typeof buildApp>

const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

const signUp = (app: App) => signUpVerified(app, app.recording)

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/auth/log-in", () => {
  test("returns 200 with a token and the cookie for the right password, email in any case", async () => {
    const app = buildApp()
    await signUp(app)

    const response = await app.request("/v1/auth/log-in", json({ email: " ADA@example.com ", password: "correct horse" }))

    expect(response.status).toBe(200)
    const body = SessionResponse.parse(await response.json())
    expect(body.email).toBe("ada@example.com")
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain(`harness_session=${body.token}`)
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect(cookie).toContain("Max-Age=2592000")
  })

  test("returns the same 401 unauthenticated body for a wrong password and an unknown email", async () => {
    const app = buildApp()
    await signUp(app)

    const wrongPassword = await app.request("/v1/auth/log-in", json({ email: "ada@example.com", password: "wrong horse" }))
    const unknownEmail = await app.request("/v1/auth/log-in", json({ email: "nobody@example.com", password: "correct horse" }))

    expect(wrongPassword.status).toBe(401)
    expect(unknownEmail.status).toBe(401)
    const first = await wrongPassword.text()
    expect(ErrorResponse.parse(JSON.parse(first))).toEqual({ code: "unauthenticated" })
    expect(await unknownEmail.text()).toBe(first)
    expect(wrongPassword.headers.get("set-cookie")).toBeNull()
  })

  test("accepts a short password so wrong credentials get 401, not 400", async () => {
    const response = await buildApp().request("/v1/auth/log-in", json({ email: "ada@example.com", password: "x" }))

    expect(response.status).toBe(401)
  })

  const invalidBodies: ReadonlyArray<readonly [string, unknown]> = [
    ["an empty password", { email: "ada@example.com", password: "" }],
    ["a password over 128 characters", { email: "ada@example.com", password: "x".repeat(129) }],
    ["a missing email", { password: "correct horse" }],
  ]
  for (const [name, body] of invalidBodies) {
    test(`returns 400 invalid_input for ${name}`, async () => {
      const response = await buildApp().request("/v1/auth/log-in", json(body))

      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    })
  }
})

describe("POST /v1/auth/log-in for an unverified user", () => {
  const signedUpUnverified = async (app: App) => {
    const response = await app.request("/v1/auth/sign-up", json({ email: "ada@example.com", password: "correct horse" }))
    return VerificationRequiredResponse.parse(await response.json())
  }

  test("answers 202 with a new token and no cookie, emails a new code, and voids the previous token", async () => {
    const app = buildApp()
    const earlier = await signedUpUnverified(app)

    const response = await app.request("/v1/auth/log-in", json({ email: "ada@example.com", password: "correct horse" }))

    expect(response.status).toBe(202)
    const body = VerificationRequiredResponse.parse(await response.json())
    expect(body.email).toBe("ada@example.com")
    expect(body.verificationToken).not.toBe(earlier.verificationToken)
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(app.recording.sentTo("ada@example.com")).toHaveLength(2)
    const stale = await app.request(
      "/v1/auth/verify",
      json({ verificationToken: earlier.verificationToken, code: codeFrom(app.recording.sentTo("ada@example.com")[1]) }),
    )
    expect(stale.status).toBe(401)
    const fresh = await app.request(
      "/v1/auth/verify",
      json({ verificationToken: body.verificationToken, code: codeFrom(app.recording.sentTo("ada@example.com")[1]) }),
    )
    expect(fresh.status).toBe(200)
  })

  test("answers the same 401 body as an unknown email for a wrong password, and sends no email", async () => {
    const app = buildApp()
    await signedUpUnverified(app)

    const wrongPassword = await app.request("/v1/auth/log-in", json({ email: "ada@example.com", password: "wrong horse" }))
    const unknownEmail = await app.request("/v1/auth/log-in", json({ email: "nobody@example.com", password: "wrong horse" }))

    expect(wrongPassword.status).toBe(401)
    const first = await wrongPassword.text()
    expect(ErrorResponse.parse(JSON.parse(first))).toEqual({ code: "unauthenticated" })
    expect(await unknownEmail.text()).toBe(first)
    expect(wrongPassword.headers.get("set-cookie")).toBeNull()
    expect(app.recording.sent).toHaveLength(1)
  })
})

describe("POST /v1/auth/log-out", () => {
  test("returns 204, clears the cookie and revokes the token", async () => {
    const app = buildApp()
    const { token } = await signUp(app)

    const response = await app.request("/v1/auth/log-out", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(204)
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0")
    const after = await app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })
    expect(after.status).toBe(401)
    expect(ErrorResponse.parse(await after.json())).toEqual({ code: "unauthenticated" })
  })

  test("accepts the cookie and leaves another session of the same user valid", async () => {
    const app = buildApp()
    const first = await signUp(app)
    const loginResponse = await app.request("/v1/auth/log-in", json({ email: "ada@example.com", password: "correct horse" }))
    const second = SessionResponse.parse(await loginResponse.json())

    const response = await app.request("/v1/auth/log-out", {
      method: "POST",
      headers: { cookie: `harness_session=${first.token}` },
    })

    expect(response.status).toBe(204)
    const other = await app.request("/v1/users/me", { headers: { authorization: `Bearer ${second.token}` } })
    expect(other.status).toBe(200)
    expect(CurrentUserResponse.parse(await other.json())).toEqual({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })
  })

  test("returns 401 unauthenticated without a session", async () => {
    const response = await buildApp().request("/v1/auth/log-out", { method: "POST" })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
  })
})

describe("POST /v1/auth/log-in with a body that is not JSON", () => {
  const nonJsonBodies: ReadonlyArray<readonly [string, string, string]> = [
    ["text/plain", "text/plain", "email=ada@example.com"],
    ["a form", "application/x-www-form-urlencoded", "email=ada%40example.com&password=correct+horse"],
  ]
  for (const [name, contentType, body] of nonJsonBodies) {
    test(`returns 400 invalid_input for ${name} without an error log`, async () => {
      const failed = spyOn(console, "error").mockImplementation(() => {})

      const response = await buildApp().request("/v1/auth/log-in", {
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

describe("sessions of two users", () => {
  const signUpAs = (app: App, email: string) => signUpVerified(app, app.recording, email)
  const me = (app: App, token: string) => app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })
  const logOut = (app: App, token: string) =>
    app.request("/v1/auth/log-out", { method: "POST", headers: { authorization: `Bearer ${token}` } })

  test("logging B out leaves A's session valid", async () => {
    const app = buildApp()
    const userA = await signUpAs(app, "ada@example.com")
    const userB = await signUpAs(app, "grace@example.com")

    expect((await logOut(app, userB.token)).status).toBe(204)

    expect((await me(app, userB.token)).status).toBe(401)
    const stillA = await me(app, userA.token)
    expect(stillA.status).toBe(200)
    expect(CurrentUserResponse.parse(await stillA.json())).toEqual({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })
  })

  test("A's token ends A's session only, never B's", async () => {
    const app = buildApp()
    const userA = await signUpAs(app, "ada@example.com")
    const userB = await signUpAs(app, "grace@example.com")

    await logOut(app, userA.token)

    const stillB = await me(app, userB.token)
    expect(stillB.status).toBe(200)
    expect(CurrentUserResponse.parse(await stillB.json())).toEqual({ email: "grace@example.com", username: null, fullName: null, avatarUrl: null })
  })

  test("returns 401 session_expired when logging out with an expired session", async () => {
    let current = new Date("2026-01-01T00:00:00Z")
    const recording = createRecordingMailer()
    const app = Object.assign(
      createApp({
        checkDatabase: async () => {},
        ...createInMemoryRepositories(),
        mailer: recording.mailer,
        now: () => current,
        appBaseUrl: "https://harness.example.com",
        cookieSecure: true,
        clientAddress: () => "unknown",
      }),
      { recording },
    )
    const { token } = await signUpAs(app, "ada@example.com")
    current = new Date(current.getTime() + 31 * DAY)

    const response = await logOut(app, token)

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "session_expired" })
  })
})

describe("POST /v1/auth/log-in throttling", () => {
  const MINUTE = 60 * 1000
  let current = new Date("2026-01-01T00:00:00Z").getTime()
  beforeEach(() => {
    current = new Date("2026-01-01T00:00:00Z").getTime()
  })
  const buildClockedApp = () => {
    const recording = createRecordingMailer()
    const app = createApp({
      checkDatabase: async () => {},
      ...createInMemoryRepositories(),
      mailer: recording.mailer,
      now: () => new Date(current),
      appBaseUrl: "https://harness.example.com",
      cookieSecure: true,
      clientAddress: () => "unknown",
    })
    return Object.assign(app, { recording })
  }

  const logIn = (app: App, email: string, password: string) => app.request("/v1/auth/log-in", json({ email, password }))
  const failTimes = async (app: App, count: number, email = "ada@example.com") => {
    for (let attempt = 0; attempt < count; attempt++) await logIn(app, email, "wrong horse")
  }

  test("returns 429 too_many_attempts on the 6th attempt after 5 failures, even with the right password", async () => {
    const app = buildClockedApp()
    await signUp(app)
    await failTimes(app, 5)

    const response = await logIn(app, "ada@example.com", "correct horse")

    expect(response.status).toBe(429)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "too_many_attempts" })
  })

  test("keeps answering 429 until the 15-minute block has passed, then accepts the right password", async () => {
    const app = buildClockedApp()
    await signUp(app)
    await failTimes(app, 5)

    current += 14 * MINUTE
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(429)

    current += 2 * MINUTE
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(200)
  })

  test("keeps the block after the first failure left the window and lifts it 15 minutes after the last", async () => {
    const app = buildClockedApp()
    await signUp(app)
    for (let attempt = 0; attempt < 5; attempt++) {
      await logIn(app, "ada@example.com", "wrong horse")
      current += 3 * MINUTE
    }

    current += MINUTE
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(429)

    current += 11 * MINUTE
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(200)
  })

  test("counts failures per normalised email, so another email is not blocked", async () => {
    const app = buildClockedApp()
    await signUp(app)
    for (const email of ["ada@example.com", " ADA@example.com ", "Ada@Example.com", "ada@example.com", "ada@EXAMPLE.com"]) {
      await logIn(app, email, "wrong horse")
    }

    const sameUser = await logIn(app, "ada@example.com", "correct horse")
    const other = await logIn(app, "grace@example.com", "wrong horse")

    expect(sameUser.status).toBe(429)
    expect(other.status).toBe(401)
  })

  test("counts failures for an unknown email too", async () => {
    const app = buildClockedApp()
    await failTimes(app, 5, "nobody@example.com")

    const response = await logIn(app, "nobody@example.com", "wrong horse")

    expect(response.status).toBe(429)
  })

  test("a successful log in resets the failure count", async () => {
    const app = buildClockedApp()
    await signUp(app)
    await failTimes(app, 4)
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(200)
    await failTimes(app, 4)

    const response = await logIn(app, "ada@example.com", "correct horse")

    expect(response.status).toBe(200)
  })

  test("does not share failure counts between app instances", async () => {
    const first = buildClockedApp()
    const second = buildClockedApp()
    await failTimes(first, 5)

    const response = await logIn(second, "ada@example.com", "wrong horse")

    expect(response.status).toBe(401)
  })

  test("logs each throttle hit as auth_throttled without the email", async () => {
    const app = buildClockedApp()
    await signUp(app)
    await failTimes(app, 5)
    logged.mockClear()

    await logIn(app, "ada@example.com", "correct horse")

    const lines = logged.mock.calls.map((call) => String(call[0]))
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ message: "auth_throttled", action: "log_in" })
    expect(lines.join("\n")).not.toContain("ada@example.com")
  })

  test("lets at most 5 concurrent attempts reach verification and refuses the rest, even the right password", async () => {
    const repositories = createInMemoryRepositories()
    let lookups = 0
    const recording = createRecordingMailer()
    const app = Object.assign(
      createApp({
        checkDatabase: async () => {},
        ...repositories,
        mailer: recording.mailer,
        userRepository: {
          ...repositories.userRepository,
          findByEmail: (email) => (lookups++, repositories.userRepository.findByEmail(email)),
        },
        now: () => new Date(current),
        appBaseUrl: "https://harness.example.com",
        cookieSecure: true,
        clientAddress: () => "unknown",
      }),
      { recording },
    )
    await signUp(app)
    lookups = 0

    const wrong = Array.from({ length: 10 }, () => logIn(app, "ada@example.com", "wrong horse"))
    const right = logIn(app, "ada@example.com", "correct horse")
    const responses = await Promise.all([...wrong, right])

    expect(lookups).toBeLessThanOrEqual(5)
    expect(responses.filter((response) => response.status === 429)).toHaveLength(6)
    expect((await right).status).toBe(429)
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(429)
  })

  test("does not block when 4 right passwords and 1 typo run in parallel, then the right password", async () => {
    const app = buildClockedApp()
    await signUp(app)

    await Promise.all([
      logIn(app, "ada@example.com", "correct horse"),
      logIn(app, "ada@example.com", "correct horse"),
      logIn(app, "ada@example.com", "wrong horse"),
      logIn(app, "ada@example.com", "correct horse"),
      logIn(app, "ada@example.com", "correct horse"),
    ])

    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(200)
  })

  test("does not block when 3 wrong, 1 right and 1 wrong run in parallel, then the right password", async () => {
    const app = buildClockedApp()
    await signUp(app)

    await Promise.all([
      logIn(app, "ada@example.com", "wrong horse"),
      logIn(app, "ada@example.com", "wrong horse"),
      logIn(app, "ada@example.com", "wrong horse"),
      logIn(app, "ada@example.com", "correct horse"),
      logIn(app, "ada@example.com", "wrong horse"),
    ])

    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(200)
  })

  test("does not count log ins that throw as failed attempts", async () => {
    const repositories = createInMemoryRepositories()
    let failing = false
    const recording = createRecordingMailer()
    const app = Object.assign(
      createApp({
        checkDatabase: async () => {},
        ...repositories,
        mailer: recording.mailer,
        userRepository: {
          ...repositories.userRepository,
          findByEmail: (email) =>
            failing ? Promise.reject(new Error("repository down")) : repositories.userRepository.findByEmail(email),
        },
        now: () => new Date(current),
        appBaseUrl: "https://harness.example.com",
        cookieSecure: true,
        clientAddress: () => "unknown",
      }),
      { recording },
    )
    await signUp(app)
    failing = true
    for (let attempt = 0; attempt < 6; attempt++) {
      expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(500)
    }
    failing = false

    const response = await logIn(app, "ada@example.com", "correct horse")

    expect(response.status).toBe(200)
  })

  test("does not count concurrent log ins that throw after an async delay as failed attempts", async () => {
    const repositories = createInMemoryRepositories()
    let failing = false
    const recording = createRecordingMailer()
    const app = Object.assign(
      createApp({
        checkDatabase: async () => {},
        ...repositories,
        mailer: recording.mailer,
        userRepository: {
          ...repositories.userRepository,
          findByEmail: async (email) => {
            if (!failing) return repositories.userRepository.findByEmail(email)
            await new Promise((resolve) => setTimeout(resolve, 5))
            throw new Error("repository down")
          },
        },
        now: () => new Date(current),
        appBaseUrl: "https://harness.example.com",
        cookieSecure: true,
        clientAddress: () => "unknown",
      }),
      { recording },
    )
    await signUp(app)
    failing = true

    const outage = await Promise.all(Array.from({ length: 5 }, () => logIn(app, "ada@example.com", "correct horse")))
    failing = false

    expect(outage.map((response) => response.status)).toEqual([500, 500, 500, 500, 500])
    expect((await logIn(app, "ada@example.com", "wrong horse")).status).toBe(401)
    expect((await logIn(app, "ada@example.com", "correct horse")).status).toBe(200)
  })
})
