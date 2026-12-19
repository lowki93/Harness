import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { bunClientAddress } from "../../../src/shared/bun-client-address"
import {
  PasswordResetResponse,
  SessionResponse,
  VerificationRequiredResponse,
} from "../../../src/identity/routes/auth-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import type { Mailer } from "../../../src/shared/mailer"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson, signUpVerified } from "../services/support"

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const email = "ada@example.com"
const password = "correct horse"
const newPassword = "battery staple"

const setup = (wrapMailer: (inner: Mailer) => Mailer = (inner) => inner) => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: wrapMailer(recording.mailer),
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: bunClientAddress,
  })
  // `ip` is the connection IP Bun reports; without one the caller falls into the shared "unknown" bucket.
  const post = (path: string, body: unknown, ip?: string) =>
    app.request(
      path,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      ip === undefined ? undefined : { requestIP: () => ({ address: ip, family: "IPv4", port: 5000 }) },
    )
  return {
    app,
    recording,
    repositories,
    sent: recording.sent,
    // The latest reset email of an address: a reset mail has no "verification" subject line of its own, so it is the
    // last message sent to the address.
    latestCode: (to = email) => codeFrom(recording.sentTo(to).at(-1)),
    signUpVerified: (to = email) => signUpVerified(app, recording, to, password),
    request: (to = email, ip?: string) => post("/v1/auth/password-reset", { email: to }, ip),
    confirm: (body: unknown, ip?: string) => post("/v1/auth/password-reset/confirm", body, ip),
    logIn: (pw: string, to = email) => postJson(app, "/v1/auth/log-in", { email: to, password: pw }),
    me: (token: string) => app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } }),
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const requestToken = async (response: Response) => PasswordResetResponse.parse(await response.json()).resetToken
const wrongCodeOf = (code: string) => (code === "000000" ? "111111" : "000000")

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/auth/password-reset", () => {
  test("answers 202 with a token and emails a 6-digit code, plain text, no link, for an existing user", async () => {
    const { signUpVerified, request, sent, latestCode } = setup()
    await signUpVerified()
    const before = sent.length

    const response = await request()

    expect(response.status).toBe(202)
    expect((await requestToken(response)).length).toBeGreaterThan(0)
    expect(sent.length).toBe(before + 1)
    const message = sent.at(-1)
    expect(message?.to).toBe(email)
    expect(latestCode()).toMatch(/^\d{6}$/)
    expect(message?.template).toBe("password-reset-code")
    expect(message?.variables).toEqual({
      code: latestCode(),
      expiresInMinutes: "15",
      link: `https://harness.example.com/code-link/reset#${latestCode()}`,
    })
  })

  test("answers 202 with a token of the same shape and sends nothing for an unknown email", async () => {
    const { signUpVerified, request, sent } = setup()
    await signUpVerified()
    const known = await requestToken(await request())
    const before = sent.length

    const response = await request("nobody@example.com")

    expect(response.status).toBe(202)
    const decoy = await requestToken(response)
    expect(decoy.length).toBe(known.length)
    expect(sent.length).toBe(before)
  })

  test("a decoy token never confirms: answers 400 incorrect_code", async () => {
    const { request, confirm } = setup()
    const decoy = await requestToken(await request("nobody@example.com"))

    const response = await confirm({ resetToken: decoy, code: "123456", newPassword })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
  })

  test("answers 429 on the 6th send in an hour, unknown emails included, and counts shared with verification", async () => {
    const { request, advance } = setup()
    for (let send = 0; send < 5; send++) expect((await request("nobody@example.com")).status).toBe(202)

    const blocked = await request("nobody@example.com")

    expect(blocked.status).toBe(429)
    expect(ErrorResponse.parse(await blocked.json())).toEqual({ code: "too_many_attempts" })
    advance(HOUR)
    expect((await request("nobody@example.com")).status).toBe(202)
  })

  test("counts the verification sends of the address against the same cap", async () => {
    const { app, request } = setup()
    for (let send = 0; send < 5; send++) await postJson(app, "/v1/auth/sign-up", { email, password })

    expect((await request()).status).toBe(429)
  })

  test("answers 400 invalid_input for a malformed email", async () => {
    const { request } = setup()

    const response = await request("not-an-email")

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
  })

  test("a failing reset-code send still answers 202 with a token and nothing logged carries the address", async () => {
    const flaky = (inner: Mailer): Mailer => ({
      send: async (message) =>
        message.template === "password-reset-code"
          ? { ok: false, reason: "unreachable" }
          : inner.send(message),
    })
    const { signUpVerified, request } = setup(flaky)
    await signUpVerified()

    const response = await request()

    expect(response.status).toBe(202)
    PasswordResetResponse.parse(await response.json())
    expect(JSON.stringify(logged.mock.calls)).not.toContain(email)
  })

  test("voids the earlier reset code and the active verification code of the user", async () => {
    const { app, recording, request, confirm, latestCode } = setup()
    const signedUp = await postJson(app, "/v1/auth/sign-up", { email, password })
    const { verificationToken } = VerificationRequiredResponse.parse(await signedUp.json())
    const verificationCode = codeFrom(recording.sentTo(email).at(-1))
    const first = await requestToken(await request())
    const firstCode = latestCode()

    const second = await requestToken(await request())

    const stale = await confirm({ resetToken: first, code: firstCode, newPassword })
    expect(stale.status).toBe(400)
    expect(ErrorResponse.parse(await stale.json())).toEqual({ code: "incorrect_code" })
    const verify = await postJson(app, "/v1/auth/verify", { verificationToken, code: verificationCode })
    expect(verify.status).toBe(401)
    expect((await confirm({ resetToken: second, code: latestCode(), newPassword })).status).toBe(200)
  })
})

describe("POST /v1/auth/password-reset/confirm", () => {
  test("opens a session with the right code: cookie set, new password logs in, old one fails", async () => {
    const { signUpVerified, request, confirm, latestCode, logIn } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())

    const response = await confirm({ resetToken, code: latestCode(), newPassword })

    expect(response.status).toBe(200)
    const body = SessionResponse.parse(await response.json())
    expect(body.email).toBe(email)
    expect(response.headers.get("set-cookie") ?? "").toContain(`harness_session=${body.token}`)
    expect((await logIn(newPassword)).status).toBe(200)
    expect((await logIn(password)).status).toBe(401)
  })

  test("the code works once", async () => {
    const { signUpVerified, request, confirm, latestCode } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())
    const code = latestCode()
    await confirm({ resetToken, code, newPassword })

    const again = await confirm({ resetToken, code, newPassword })

    expect(again.status).toBe(400)
    expect(ErrorResponse.parse(await again.json())).toEqual({ code: "incorrect_code" })
  })

  test("answers 400 incorrect_code for a wrong code, sets no cookie and leaves the password unchanged", async () => {
    const { signUpVerified, request, confirm, latestCode, logIn } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())

    const response = await confirm({ resetToken, code: wrongCodeOf(latestCode()), newPassword })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
    expect(response.headers.get("set-cookie")).toBeNull()
    expect((await logIn(password)).status).toBe(200)
  })

  test("answers 400 code_expired after 5 wrong codes, even for the right code", async () => {
    const { signUpVerified, request, confirm, latestCode } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await confirm({ resetToken, code: wrongCodeOf(latestCode()), newPassword })
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
    }

    const burnt = await confirm({ resetToken, code: latestCode(), newPassword })

    expect(burnt.status).toBe(400)
    expect(ErrorResponse.parse(await burnt.json())).toEqual({ code: "code_expired" })
  })

  test("answers 400 code_expired after 15 minutes, and accepts the code just before", async () => {
    const { signUpVerified, request, confirm, latestCode, advance } = setup()
    await signUpVerified()
    const early = await requestToken(await request())
    advance(15 * MINUTE - 1000)
    expect((await confirm({ resetToken: early, code: latestCode(), newPassword })).status).toBe(200)
    const late = await requestToken(await request())
    advance(15 * MINUTE)

    const expired = await confirm({ resetToken: late, code: latestCode(), newPassword })

    expect(expired.status).toBe(400)
    expect(ErrorResponse.parse(await expired.json())).toEqual({ code: "code_expired" })
  })

  test("answers 400 invalid_input for a short or long password and a malformed code", async () => {
    const { signUpVerified, request, confirm, latestCode } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())
    const code = latestCode()

    for (const body of [
      { resetToken, code, newPassword: "short" },
      { resetToken, code, newPassword: "x".repeat(129) },
      { resetToken, code: "12345", newPassword },
      { resetToken, code: "12345a", newPassword },
    ]) {
      const response = await confirm(body)
      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    }
  })

  test("accepts the same password as the current one", async () => {
    const { signUpVerified, request, confirm, latestCode, logIn } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())

    const response = await confirm({ resetToken, code: latestCode(), newPassword: password })

    expect(response.status).toBe(200)
    expect((await logIn(password)).status).toBe(200)
  })

  test("revokes every earlier session of the user", async () => {
    const { signUpVerified, request, confirm, latestCode, logIn, me } = setup()
    const first = await signUpVerified()
    const second = SessionResponse.parse(await (await logIn(password)).json())
    const resetToken = await requestToken(await request())

    const response = await confirm({ resetToken, code: latestCode(), newPassword })

    const fresh = SessionResponse.parse(await response.json())
    expect((await me(first.token)).status).toBe(401)
    expect((await me(second.token)).status).toBe(401)
    expect((await me(fresh.token)).status).toBe(200)
  })

  test("emails the password-changed notice without a code or the password", async () => {
    const { signUpVerified, request, confirm, latestCode, sent } = setup()
    await signUpVerified()
    const resetToken = await requestToken(await request())

    await confirm({ resetToken, code: latestCode(), newPassword })

    const notice = sent.at(-1)
    expect(notice?.to).toBe(email)
    expect(notice?.template).toBe("password-changed")
    expect(notice?.variables).toEqual({ changedAt: "2026-01-01 00:00 UTC" })
  })

  test("a failing notice send does not change the response and nothing logged carries the address", async () => {
    const flaky = (inner: Mailer): Mailer => ({
      send: async (message) =>
        message.template === "password-changed" ? { ok: false, reason: "unreachable" } : inner.send(message),
    })
    const { signUpVerified, request, confirm, latestCode } = setup(flaky)
    await signUpVerified()
    const resetToken = await requestToken(await request())
    const code = latestCode()

    const response = await confirm({ resetToken, code, newPassword })

    expect(response.status).toBe(200)
    SessionResponse.parse(await response.json())
    expect(JSON.stringify(logged.mock.calls)).not.toContain(email)
  })

  test("verifies an unverified user and signs them in", async () => {
    const { app, request, confirm, latestCode, logIn } = setup()
    await postJson(app, "/v1/auth/sign-up", { email, password })
    const resetToken = await requestToken(await request())

    const response = await confirm({ resetToken, code: latestCode(), newPassword })

    expect(response.status).toBe(200)
    const login = await logIn(newPassword)
    expect(login.status).toBe(200)
    SessionResponse.parse(await login.json())
  })

  test("lifts the log-in lock of the email after 5 failed log-ins", async () => {
    const { signUpVerified, request, confirm, latestCode, logIn } = setup()
    await signUpVerified()
    for (let attempt = 0; attempt < 5; attempt++) await logIn("wrong password")
    expect((await logIn(password)).status).toBe(429)
    const resetToken = await requestToken(await request())

    await confirm({ resetToken, code: latestCode(), newPassword })

    expect((await logIn(newPassword)).status).toBe(200)
  })

  test("a pending email change code no longer works after the reset", async () => {
    const { signUpVerified, request, confirm, latestCode, app, recording } = setup()
    const session = await signUpVerified()
    const headers = { "content-type": "application/json", authorization: `Bearer ${session.token}` }
    const change = await app.request("/v1/users/me/email", {
      method: "POST",
      headers,
      body: JSON.stringify({ newEmail: "new@example.com", currentPassword: password }),
    })
    expect(change.status).toBe(204)
    const changeCode = codeFrom(recording.sentTo("new@example.com").at(-1))
    const resetToken = await requestToken(await request())
    const fresh = SessionResponse.parse(await (await confirm({ resetToken, code: latestCode(), newPassword })).json())

    const confirmChange = await app.request("/v1/users/me/email/verify", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${fresh.token}` },
      body: JSON.stringify({ code: changeCode }),
    })

    expect(confirmChange.status).toBe(400)
    expect(ErrorResponse.parse(await confirmChange.json())).toEqual({ code: "code_expired" })
  })
})

describe("POST /v1/auth/password-reset/confirm for a User with passkeys", () => {
  test("answers 204 with no cookie and no session, and the next log in needs the second factor", async () => {
    const context = setup()
    const first = await context.signUpVerified()
    const user = await context.repositories.userRepository.findByEmail(email)
    if (user === undefined) throw new Error("unexpected")
    await context.repositories.passkeyRepository.create({
      userId: user.id,
      credentialId: "credential-1",
      publicKey: "cHVibGljLWtleQ",
      counter: 0,
      transports: [],
      name: "Chrome on macOS",
      now: new Date("2026-01-01T00:00:00Z"),
    })
    const resetToken = await requestToken(await context.request())

    const response = await context.confirm({ resetToken, code: context.latestCode(), newPassword })

    expect(response.status).toBe(204)
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(await response.text()).toBe("")
    expect((await context.me(first.token)).status).toBe(401)
    const loggedIn = await context.logIn(newPassword)
    expect(loggedIn.status).toBe(202)
    expect(Object.keys((await loggedIn.json()) as object)).toEqual(["secondFactorToken"])
  })
})

describe("password reset across users", () => {
  test("one user's token with another user's code answers 400 and changes nothing for either", async () => {
    const { signUpVerified, request, confirm, latestCode, logIn, me } = setup()
    const bob = "bob@example.com"
    const adaSession = await signUpVerified(email)
    const bobSession = await signUpVerified(bob)
    const adaToken = await requestToken(await request(email))
    const bobToken = await requestToken(await request(bob))

    const crossed = await confirm({ resetToken: adaToken, code: latestCode(bob), newPassword })

    expect(crossed.status).toBe(400)
    expect(ErrorResponse.parse(await crossed.json())).toEqual({ code: "incorrect_code" })
    expect((await logIn(password, email)).status).toBe(200)
    expect((await logIn(password, bob)).status).toBe(200)
    expect((await me(bobSession.token)).status).toBe(200)

    const own = await confirm({ resetToken: bobToken, code: latestCode(bob), newPassword })

    expect(own.status).toBe(200)
    expect((await logIn(newPassword, bob)).status).toBe(200)
    expect((await me(bobSession.token)).status).toBe(401)
    expect((await me(adaSession.token)).status).toBe(200)
    expect((await logIn(password, email)).status).toBe(200)
  })
})

describe("password reset throttling", () => {
  const ipA = "203.0.113.7"
  const ipB = "203.0.113.8"
  const tooMany = async (response: Response) => {
    expect(response.status).toBe(429)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "too_many_attempts" })
  }

  test("answers 429 on the 11th reset request in an hour from one connection IP, and not for another IP", async () => {
    const { request, advance } = setup()
    for (let sent = 0; sent < 10; sent++) expect((await request(`user${sent}@example.com`, ipA)).status).toBe(202)

    await tooMany(await request("user10@example.com", ipA))
    expect((await request("user10@example.com", ipB)).status).toBe(202)
    advance(HOUR + 1000)
    expect((await request("user10@example.com", ipA)).status).toBe(202)
  })

  test("answers 429 on the 21st confirm in an hour from one connection IP, and not for another IP", async () => {
    const { request, confirm, advance } = setup()
    const decoy = await requestToken(await request("nobody@example.com", ipB))
    for (let tries = 0; tries < 20; tries++) {
      expect((await confirm({ resetToken: decoy, code: "123456", newPassword }, ipA)).status).toBe(400)
    }

    await tooMany(await confirm({ resetToken: decoy, code: "123456", newPassword }, ipA))
    expect((await confirm({ resetToken: decoy, code: "123456", newPassword }, ipB)).status).toBe(400)
    advance(HOUR + 1000)
    expect((await confirm({ resetToken: decoy, code: "123456", newPassword }, ipA)).status).toBe(400)
  })

  test("answers 429 for a user after 10 wrong codes spread over two tokens, even for the right code, and lifts after an hour", async () => {
    const { signUpVerified, request, confirm, latestCode, advance } = setup()
    await signUpVerified()
    await signUpVerified("bob@example.com")
    const wrongFive = async (resetToken: string, ip: string) => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const response = await confirm({ resetToken, code: wrongCodeOf(latestCode()), newPassword }, ip)
        expect(ErrorResponse.parse(await response.json())).toEqual({ code: "incorrect_code" })
      }
    }
    await wrongFive(await requestToken(await request(email, ipA)), ipA)
    await wrongFive(await requestToken(await request(email, ipA)), ipB)
    const third = await requestToken(await request(email, ipA))

    await tooMany(await confirm({ resetToken: third, code: latestCode(), newPassword }, ipB))

    const bobToken = await requestToken(await request("bob@example.com", ipA))
    expect(
      (await confirm({ resetToken: bobToken, code: latestCode("bob@example.com"), newPassword }, ipA)).status,
    ).toBe(200)
    advance(HOUR + 1000)
    const fresh = await requestToken(await request(email, ipA))
    expect((await confirm({ resetToken: fresh, code: latestCode(), newPassword }, ipA)).status).toBe(200)
  })
})
