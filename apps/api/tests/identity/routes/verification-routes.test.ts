import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import {
  SessionResponse,
  VerificationRequiredResponse,
} from "../../../src/identity/routes/auth-routes"
import { CurrentUserResponse } from "../../../src/identity/routes/user-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { verifyPassword } from "../../../src/shared/password"
import type { Mailer } from "../../../src/shared/mailer"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson } from "../services/support"

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const credentials = { email: "ada@example.com", password: "correct horse" }

const setup = (mailerOverride?: Mailer) => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: mailerOverride ?? recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  const signUp = async (email = credentials.email) => {
    const response = await postJson(app, "/v1/auth/sign-up", { email, password: credentials.password })
    return VerificationRequiredResponse.parse(await response.json())
  }
  return {
    app,
    repositories,
    sent: recording.sent,
    latestCode: (email = credentials.email) => codeFrom(recording.sentTo(email).at(-1)),
    signUp,
    verify: (body: unknown) => postJson(app, "/v1/auth/verify", body),
    resend: (body: unknown) => postJson(app, "/v1/auth/verification/resend", body),
    logIn: (password = credentials.password, email = credentials.email) =>
      postJson(app, "/v1/auth/log-in", { email, password }),
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const wrongCodeOf = (code: string) => (code === "000000" ? "111111" : "000000")

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/auth/verify", () => {
  test("opens a session with the code from the email: same cookie as log in, then me and log in answer 200", async () => {
    const { app, signUp, verify, latestCode, logIn } = setup()
    const { verificationToken } = await signUp()

    const response = await verify({ verificationToken, code: latestCode() })

    expect(response.status).toBe(200)
    const body = SessionResponse.parse(await response.json())
    expect(body.email).toBe("ada@example.com")
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain(`harness_session=${body.token}`)
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect(cookie).toContain("Max-Age=2592000")
    expect(cookie).toContain("Secure")
    const me = await app.request("/v1/users/me", { headers: { cookie: `harness_session=${body.token}` } })
    expect(me.status).toBe(200)
    expect(CurrentUserResponse.parse(await me.json())).toEqual({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })
    expect((await logIn()).status).toBe(200)
  })

  test("answers 400 incorrect_code for a wrong code and sets no cookie", async () => {
    const { signUp, verify, latestCode } = setup()
    const { verificationToken } = await signUp()

    const response = await verify({ verificationToken, code: wrongCodeOf(latestCode()) })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
    expect(response.headers.get("set-cookie")).toBeNull()
  })

  test("answers 400 code_expired after 5 wrong codes, even for the right code, and a later code works", async () => {
    const { signUp, verify, latestCode, resend } = setup()
    const { verificationToken } = await signUp()
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await verify({ verificationToken, code: wrongCodeOf(latestCode()) })
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
    }

    const burnt = await verify({ verificationToken, code: latestCode() })

    expect(burnt.status).toBe(400)
    expect(ErrorResponse.parse(await burnt.json())).toEqual({ code: "code_expired" })
    await resend({ verificationToken })
    expect((await verify({ verificationToken, code: latestCode() })).status).toBe(200)
  })

  test("answers 400 code_expired once 15 minutes have passed, and a later code works", async () => {
    const { signUp, verify, latestCode, resend, advance } = setup()
    const { verificationToken } = await signUp()

    advance(15 * MINUTE)
    const expired = await verify({ verificationToken, code: latestCode() })

    expect(expired.status).toBe(400)
    expect(ErrorResponse.parse(await expired.json())).toEqual({ code: "code_expired" })
    await resend({ verificationToken })
    expect((await verify({ verificationToken, code: latestCode() })).status).toBe(200)
  })

  test("still accepts the code just before the 15 minutes pass", async () => {
    const { signUp, verify, latestCode, advance } = setup()
    const { verificationToken } = await signUp()

    advance(15 * MINUTE - 1000)

    expect((await verify({ verificationToken, code: latestCode() })).status).toBe(200)
  })

  test("voids the earlier code once resend sends a new one", async () => {
    const { signUp, verify, latestCode, resend } = setup()
    const { verificationToken } = await signUp()
    const firstCode = latestCode()
    await resend({ verificationToken })
    const secondCode = latestCode()
    // Guards the one-in-a-million draw of two equal codes.
    if (firstCode === secondCode) return

    const response = await verify({ verificationToken, code: firstCode })

    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
    expect((await verify({ verificationToken, code: secondCode })).status).toBe(200)
  })

  test("answers 401 unauthenticated for a token replaced by a later sign-up, even with the newest code", async () => {
    const { signUp, verify, resend, latestCode } = setup()
    const earlier = await signUp()
    const later = await signUp()

    const response = await verify({ verificationToken: earlier.verificationToken, code: latestCode() })
    const resent = await resend({ verificationToken: earlier.verificationToken })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(resent.status).toBe(401)
    expect(later.verificationToken).not.toBe(earlier.verificationToken)
  })

  test("answers 401 unauthenticated on verify and resend for the token of an already verified user", async () => {
    const { signUp, verify, resend, latestCode } = setup()
    const { verificationToken } = await signUp()
    const code = latestCode()
    await verify({ verificationToken, code })

    const again = await verify({ verificationToken, code })
    const resent = await resend({ verificationToken })

    expect(again.status).toBe(401)
    expect(again.headers.get("set-cookie")).toBeNull()
    expect(ErrorResponse.parse(await again.json())).toEqual({ code: "unauthenticated" })
    expect(resent.status).toBe(401)
  })

  test("answers 401 unauthenticated for an unknown token", async () => {
    const response = await setup().verify({ verificationToken: "nope", code: "123456" })

    expect(response.status).toBe(401)
  })

  const invalidVerifyBodies: ReadonlyArray<readonly [string, unknown]> = [
    ["a code of 5 digits", { verificationToken: "token", code: "12345" }],
    ["a code of 7 digits", { verificationToken: "token", code: "1234567" }],
    ["a code with letters", { verificationToken: "token", code: "12345a" }],
    ["a number as code", { verificationToken: "token", code: 123456 }],
    ["a missing token", { code: "123456" }],
    ["an empty token", { verificationToken: "", code: "123456" }],
    ["an oversized token", { verificationToken: "x".repeat(129), code: "123456" }],
  ]
  for (const [name, body] of invalidVerifyBodies) {
    test(`answers 400 invalid_input for ${name}`, async () => {
      const response = await setup().verify(body)

      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    })
  }
})

describe("POST /v1/auth/verification/resend", () => {
  test("answers 204, sends a new email and keeps the token valid", async () => {
    const { signUp, resend, verify, latestCode, sent } = setup()
    const { verificationToken } = await signUp()

    const response = await resend({ verificationToken })

    expect(response.status).toBe(204)
    expect(sent).toHaveLength(2)
    expect((await verify({ verificationToken, code: latestCode() })).status).toBe(200)
  })

  test("answers 400 invalid_input for a missing or oversized token", async () => {
    const { resend } = setup()

    for (const body of [{}, { verificationToken: "" }, { verificationToken: "x".repeat(129) }]) {
      const response = await resend(body)
      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    }
  })
})

describe("the hourly send cap", () => {
  test("answers 429 too_many_attempts on the 6th send across sign-up, log in and resend, and sends nothing", async () => {
    const { app, signUp, resend, logIn, sent } = setup()
    await signUp()
    await logIn()
    const current = VerificationRequiredResponse.parse(await (await logIn()).json())
    await resend({ verificationToken: current.verificationToken })
    await resend({ verificationToken: current.verificationToken })
    expect(sent).toHaveLength(5)

    const resent = await resend({ verificationToken: current.verificationToken })
    const loggedIn = await logIn()
    const signedUp = await postJson(app, "/v1/auth/sign-up", credentials)

    expect(resent.status).toBe(429)
    expect(ErrorResponse.parse(await resent.json())).toEqual({ code: "too_many_attempts" })
    expect(loggedIn.status).toBe(429)
    expect(signedUp.status).toBe(429)
    expect(sent).toHaveLength(5)
  })

  test("does not replace the password at sign-up once the cap is reached", async () => {
    const { app, signUp, resend, repositories, sent } = setup()
    const { verificationToken } = await signUp()
    for (let count = 0; count < 4; count++) await resend({ verificationToken })

    const response = await postJson(app, "/v1/auth/sign-up", { email: credentials.email, password: "another one1" })

    expect(response.status).toBe(429)
    expect(sent).toHaveLength(5)
    const user = await repositories.userRepository.findByEmail(credentials.email)
    expect(await verifyPassword(credentials.password, user?.passwordHash ?? "")).toBe(true)
  })

  test("sends again once an hour has passed and logs auth_throttled for the cap", async () => {
    const { signUp, resend, advance, sent } = setup()
    const { verificationToken } = await signUp()
    for (let count = 0; count < 4; count++) await resend({ verificationToken })
    logged.mockClear()

    const blocked = await resend({ verificationToken })

    expect(blocked.status).toBe(429)
    const lines = logged.mock.calls.map((call) => JSON.parse(String(call[0])))
    expect(lines).toContainEqual(expect.objectContaining({ message: "auth_throttled", action: "verification_send" }))
    advance(HOUR + 1000)
    expect((await resend({ verificationToken })).status).toBe(204)
    expect(sent).toHaveLength(6)
  })
})

describe("when the mailer fails or hangs", () => {
  const failures = ["rejected", "unreachable", "timeout"] as const
  for (const reason of failures) {
    test(`sign-up 201, unverified log in 202 and resend 204 answer as usual for ${reason}`, async () => {
      const failing: Mailer = { send: async () => ({ ok: false, reason }) }
      const { signUp, logIn, resend } = setup(failing)

      const { verificationToken } = await signUp()
      const loggedIn = await logIn()
      const resent = await resend({ verificationToken: VerificationRequiredResponse.parse(await loggedIn.json()).verificationToken })

      expect(loggedIn.status).toBe(202)
      expect(resent.status).toBe(204)
    })
  }

  test("the response returns while the send never resolves", async () => {
    const hanging: Mailer = { send: () => new Promise(() => {}) }
    const { app } = setup(hanging)

    const response = await Promise.race([
      postJson(app, "/v1/auth/sign-up", credentials),
      Bun.sleep(1000).then(() => "timed out" as const),
    ])

    expect(response).not.toBe("timed out")
    expect((response as Response).status).toBe(201)
  })
})

describe("logs", () => {
  test("carry user ids only: never the email, the code or the token", async () => {
    const { signUp, verify, resend, latestCode, advance } = setup()
    const { verificationToken } = await signUp()
    const code = latestCode()
    await verify({ verificationToken, code: wrongCodeOf(code) })
    advance(16 * MINUTE)
    await verify({ verificationToken, code })
    await resend({ verificationToken })
    const fresh = latestCode()
    await verify({ verificationToken, code: fresh })

    const lines = logged.mock.calls.map((call) => String(call[0]))
    const events = lines.map((line) => JSON.parse(line) as Record<string, string>)
    const sentEvents = events.filter((event) => event["message"] === "auth_verification_sent")
    expect(sentEvents.length).toBeGreaterThanOrEqual(2)
    expect(events.filter((event) => event["message"] === "auth_verification_succeeded")).toHaveLength(1)
    const failedReasons = events
      .filter((event) => event["message"] === "auth_verification_failed")
      .map((event) => event["reason"])
    expect(failedReasons).toEqual(["incorrect", "expired"])
    for (const event of events.filter((event) => String(event["message"]).startsWith("auth_verification_"))) {
      expect(event["user_id"]).toBeDefined()
    }
    const output = lines.join("\n")
    for (const secret of ["ada@example.com", code, fresh, verificationToken]) {
      expect(output).not.toContain(secret)
    }
  })
})
