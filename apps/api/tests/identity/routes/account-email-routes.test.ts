import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SessionResponse, VerificationRequiredResponse } from "../../../src/identity/routes/auth-routes"
import { CurrentUserResponse } from "../../../src/identity/routes/user-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import type { Mailer } from "../../../src/shared/mailer"
import { createInMemoryAvatarStorage } from "../../shared/fakes/in-memory-avatar-storage"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson, signUpVerified } from "../services/support"

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const email = "ada@example.com"
const password = "correct horse"
const newEmail = "ada.new@example.com"

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  // Delegates to the recording mailer until a test swaps in a stub (sign-up needs the recording one to read its code).
  let active: Mailer = recording.mailer
  const repositories = createInMemoryRepositories()
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    avatarStorage: createInMemoryAvatarStorage().storage,
    mailer: { send: (message) => active.send(message) },
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return {
    app,
    repositories,
    recording,
    useMailer: (mailer: Mailer) => {
      active = mailer
    },
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}
type Context = ReturnType<typeof setup>

const bearer = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" })

const post = (context: Context, token: string, path: string, body?: unknown) =>
  context.app.request(`/v1/users/me/${path}`, {
    method: "POST",
    headers: bearer(token),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

const requestChange = (context: Context, token: string, body: unknown) => post(context, token, "email", body)
const confirm = (context: Context, token: string, code: string) => post(context, token, "email/verify", { code })
const resend = (context: Context, token: string) => post(context, token, "email/resend")

const logIn = (context: Context, address: string, secret = password) =>
  postJson(context.app, "/v1/auth/log-in", { email: address, password: secret })

const me = (context: Context, token: string) =>
  context.app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

const codeOf = async (response: Response) => ErrorResponse.parse(await response.json()).code
const latestCode = (context: Context, address = newEmail) => codeFrom(context.recording.sentTo(address).at(-1))
const wrongCodeOf = (code: string) => (code === "000000" ? "111111" : "000000")

// A signed-in User with a pending change to `newEmail`.
const pending = async () => {
  const context = setup()
  const { token } = await signUpVerified(context.app, context.recording)
  await requestChange(context, token, { newEmail, currentPassword: password })
  return { context, token }
}

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/users/me/email", () => {
  test("returns 204 and emails the code to the new address only; the old email stays the login", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sent.length

    const response = await requestChange(context, token, { newEmail, currentPassword: password })

    expect(response.status).toBe(204)
    const sent = context.recording.sent.slice(sentBefore)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.to).toBe(newEmail)
    expect(sent[0]?.template).toBe("email-change-code")
    expect(sent[0]?.variables).toEqual({
      code: latestCode(context),
      expiresInMinutes: "15",
      link: `https://harness.example.com/code-link/email-change#${latestCode(context)}`,
    })
    expect(CurrentUserResponse.parse(await (await me(context, token)).json()).email).toBe(email)
    expect((await logIn(context, email)).status).toBe(200)
    expect((await logIn(context, newEmail)).status).toBe(401)
  })

  test.each([
    ["the same address", email],
    ["the same address in another case with spaces", `  ${email.toUpperCase()} `],
  ])("returns 400 email_unchanged for %s: no email, no pending row", async (_name, address) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sent.length

    const response = await requestChange(context, token, { newEmail: address, currentPassword: password })

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("email_unchanged")
    expect(context.recording.sent).toHaveLength(sentBefore)
    expect(await codeOf(await confirm(context, token, "123456"))).toBe("code_expired")
  })

  test("returns 409 email_taken for an address held by a verified User: no email, no pending row", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await signUpVerified(context.app, context.recording, "grace@example.com")
    const sentBefore = context.recording.sent.length

    const response = await requestChange(context, token, { newEmail: "Grace@Example.com", currentPassword: password })

    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe("email_taken")
    expect(context.recording.sent).toHaveLength(sentBefore)
    expect(await codeOf(await confirm(context, token, "123456"))).toBe("code_expired")
  })

  test("returns 403 incorrect_password for a wrong password and sends nothing", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sent.length

    const response = await requestChange(context, token, { newEmail, currentPassword: "wrong" })

    expect(response.status).toBe(403)
    expect(await codeOf(response)).toBe("incorrect_password")
    expect(context.recording.sent).toHaveLength(sentBefore)
  })

  test("shares one per-User counter with /password: 5 wrong passwords in total, then 429 until 15 minutes pass", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const wrongPassword = () =>
      post(context, token, "password", { currentPassword: "wrong", newPassword: "battery staple" })
    const wrongEmail = () => requestChange(context, token, { newEmail, currentPassword: "wrong" })

    expect((await wrongPassword()).status).toBe(403)
    expect((await wrongPassword()).status).toBe(403)
    expect((await wrongEmail()).status).toBe(403)
    expect((await wrongEmail()).status).toBe(403)
    expect((await wrongPassword()).status).toBe(403)

    const blocked = await requestChange(context, token, { newEmail, currentPassword: password })
    expect(blocked.status).toBe(429)
    expect(await codeOf(blocked)).toBe("too_many_attempts")
    context.advance(15 * MINUTE)
    expect((await requestChange(context, token, { newEmail, currentPassword: password })).status).toBe(204)
  })

  test.each([
    ["a malformed newEmail", { newEmail: "not-an-email", currentPassword: password }],
    ["a newEmail over 254 characters", { newEmail: `${"a".repeat(250)}@example.com`, currentPassword: password }],
    ["a missing currentPassword", { newEmail }],
    ["a missing newEmail", { currentPassword: password }],
  ])("returns 400 invalid_input for %s", async (_name, body) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await requestChange(context, token, body)

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("invalid_input")
  })

  test("returns 401 without a session", async () => {
    const context = setup()

    const response = await postJson(context.app, "/v1/users/me/email", { newEmail, currentPassword: password })

    expect(response.status).toBe(401)
  })

  test("a second request voids the first code: only the latest code and address apply", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await requestChange(context, token, { newEmail, currentPassword: password })
    const firstCode = latestCode(context)
    const other = "ada.other@example.com"
    await requestChange(context, token, { newEmail: other, currentPassword: password })

    const stale = await confirm(context, token, firstCode === latestCode(context, other) ? wrongCodeOf(firstCode) : firstCode)
    expect(await codeOf(stale)).toBe("incorrect_code")
    const confirmed = await confirm(context, token, latestCode(context, other))

    expect(confirmed.status).toBe(200)
    expect(CurrentUserResponse.parse(await confirmed.json()).email).toBe(other)
    expect((await logIn(context, newEmail)).status).toBe(401)
  })

  test("returns 204 for an address held by an unverified User", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await postJson(context.app, "/v1/auth/sign-up", { email: newEmail, password })

    const response = await requestChange(context, token, { newEmail, currentPassword: password })

    expect(response.status).toBe(204)
  })

  test("still returns 204 with a mailer that reports a failure or never resolves", async () => {
    for (const stub of [
      { send: async () => ({ ok: false, reason: "unreachable" }) } satisfies Mailer,
      { send: () => new Promise<never>(() => {}) } satisfies Mailer,
    ]) {
      const context = setup()
      const { token } = await signUpVerified(context.app, context.recording)
      context.useMailer(stub)

      expect((await requestChange(context, token, { newEmail, currentPassword: password })).status).toBe(204)
      expect((await resend(context, token)).status).toBe(204)
    }
  })
})

describe("POST /v1/users/me/email/verify", () => {
  test("returns 200 with the new email, seen by every session; the new email logs in and the old one does not", async () => {
    const { context, token } = await pending()
    const second = SessionResponse.parse(await (await logIn(context, email)).json())

    const response = await confirm(context, token, latestCode(context))

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json()).email).toBe(newEmail)
    expect(CurrentUserResponse.parse(await (await me(context, token)).json()).email).toBe(newEmail)
    expect(CurrentUserResponse.parse(await (await me(context, second.token)).json()).email).toBe(newEmail)
    expect((await logIn(context, newEmail)).status).toBe(200)
    expect((await logIn(context, email)).status).toBe(401)
  })

  test("another signed-in User cannot confirm or resend a pending change, and burns none of its attempts", async () => {
    const { context, token } = await pending()
    const other = await signUpVerified(context.app, context.recording, "grace@example.com")
    const original = latestCode(context)

    const stolen = await confirm(context, other.token, original)
    expect(stolen.status).toBe(400)
    expect(await codeOf(stolen)).toBe("code_expired")
    expect(CurrentUserResponse.parse(await (await me(context, other.token)).json()).email).toBe("grace@example.com")
    expect(CurrentUserResponse.parse(await (await me(context, token)).json()).email).toBe(email)

    const sentBefore = context.recording.sentTo(newEmail).length
    const resent = await resend(context, other.token)
    expect(resent.status).toBe(400)
    expect(await codeOf(resent)).toBe("code_expired")
    expect(context.recording.sentTo(newEmail)).toHaveLength(sentBefore)

    const confirmed = await confirm(context, token, original)
    expect(confirmed.status).toBe(200)
    expect(CurrentUserResponse.parse(await confirmed.json()).email).toBe(newEmail)
  })

  test("returns 400 invalid_input for a code that is not exactly 6 digits", async () => {
    const { context, token } = await pending()

    for (const code of ["12345", "1234567", "12345a", ""]) {
      const response = await confirm(context, token, code)
      expect(response.status).toBe(400)
      expect(await codeOf(response)).toBe("invalid_input")
    }
  })

  test("returns 400 incorrect_code for a wrong code and leaves the email unchanged", async () => {
    const { context, token } = await pending()

    const response = await confirm(context, token, wrongCodeOf(latestCode(context)))

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("incorrect_code")
    expect((await logIn(context, email)).status).toBe(200)
  })

  test("returns 400 code_expired after 5 wrong codes, even for the right one, and leaves the email unchanged", async () => {
    const { context, token } = await pending()
    const code = latestCode(context)
    for (let attempt = 0; attempt < 5; attempt++) {
      expect(await codeOf(await confirm(context, token, wrongCodeOf(code)))).toBe("incorrect_code")
    }

    const response = await confirm(context, token, code)

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("code_expired")
    expect((await logIn(context, email)).status).toBe(200)
  })

  test("returns 400 code_expired once 15 minutes passed and leaves the email unchanged", async () => {
    const { context, token } = await pending()
    context.advance(15 * MINUTE)

    const response = await confirm(context, token, latestCode(context))

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("code_expired")
    expect((await logIn(context, email)).status).toBe(200)
  })

  test("answers the whole profile with the public avatar URL when the user has a photo", async () => {
    const { context, token } = await pending()
    const user = await context.repositories.userRepository.findByEmail(email)
    const key = `avatars/${user?.id ?? ""}/11111111-1111-1111-1111-111111111111.jpg`
    await context.repositories.userRepository.setAvatarKey({ id: user?.id ?? "", avatarKey: key })

    const response = await confirm(context, token, latestCode(context))

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json())).toEqual({
      email: newEmail,
      username: null,
      fullName: null,
      avatarUrl: `https://media.test/${key}`,
    })
  })

  test("returns 400 code_expired with no pending change, including a second verify after a confirm", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    expect(await codeOf(await confirm(context, token, "123456"))).toBe("code_expired")
    await requestChange(context, token, { newEmail, currentPassword: password })
    const code = latestCode(context)
    expect((await confirm(context, token, code)).status).toBe(200)

    const again = await confirm(context, token, code)

    expect(again.status).toBe(400)
    expect(await codeOf(again)).toBe("code_expired")
  })

  test("returns 409 email_taken when another User verified the address meanwhile: email unchanged, pending row deleted", async () => {
    const { context, token } = await pending()
    await signUpVerified(context.app, context.recording, newEmail)

    const response = await confirm(context, token, latestCodeForChange(context))

    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe("email_taken")
    expect((await logIn(context, email)).status).toBe(200)
    expect(await codeOf(await confirm(context, token, "123456"))).toBe("code_expired")
  })

  test("removes the unverified User holding the address with its verification: its token answers 401", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const signedUp = await postJson(context.app, "/v1/auth/sign-up", { email: newEmail, password: "another secret" })
    const { verificationToken } = VerificationRequiredResponse.parse(await signedUp.json())
    await requestChange(context, token, { newEmail, currentPassword: password })

    const response = await confirm(context, token, codeFrom(context.recording.sentTo(newEmail).at(-1)))

    expect(response.status).toBe(200)
    expect((await logIn(context, newEmail)).status).toBe(200)
    const staleVerify = await postJson(context.app, "/v1/auth/verify", {
      verificationToken,
      code: codeFrom(context.recording.sentTo(newEmail)[0]),
    })
    expect(staleVerify.status).toBe(401)
  })

  test("emails exactly one notice to the old address after the confirm and none before", async () => {
    const { context, token } = await pending()
    const noticesBefore = context.recording.sentTo(email).filter((message) => message.template === "email-changed")
    expect(noticesBefore).toHaveLength(0)

    await confirm(context, token, latestCode(context))

    const notices = context.recording.sentTo(email).filter((message) => message.template === "email-changed")
    expect(notices).toHaveLength(1)
    expect(notices[0]?.variables).toEqual({ changedAt: "2026-01-01 00:00 UTC" })
    expect(context.recording.sentTo(newEmail).filter((message) => message.template === "email-changed")).toHaveLength(0)
  })

  test("still changes the email with a mailer that reports a failure or never resolves", async () => {
    for (const stub of [
      { send: async () => ({ ok: false, reason: "unreachable" }) } satisfies Mailer,
      { send: () => new Promise<never>(() => {}) } satisfies Mailer,
    ]) {
      const { context, token } = await pending()
      const code = latestCode(context)
      context.useMailer(stub)

      const response = await confirm(context, token, code)

      expect(response.status).toBe(200)
      expect((await logIn(context, newEmail)).status).toBe(200)
    }
  })

  test("returns 401 without a session", async () => {
    const context = setup()

    expect((await postJson(context.app, "/v1/users/me/email/verify", { code: "123456" })).status).toBe(401)
  })
})

describe("POST /v1/users/me/email/resend", () => {
  test("returns 204, emails a new code and voids the earlier one", async () => {
    const { context, token } = await pending()
    const first = latestCode(context)
    const sentBefore = context.recording.sentTo(newEmail).length

    const response = await resend(context, token)

    expect(response.status).toBe(204)
    expect(context.recording.sentTo(newEmail)).toHaveLength(sentBefore + 1)
    const second = latestCode(context)
    expect(await codeOf(await confirm(context, token, first === second ? wrongCodeOf(first) : first))).toBe("incorrect_code")
    expect((await confirm(context, token, second)).status).toBe(200)
  })

  test("returns 400 code_expired with no pending change and sends nothing", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sent.length

    const response = await resend(context, token)

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("code_expired")
    expect(context.recording.sent).toHaveLength(sentBefore)
  })

  test("caps sends at 5 per address per hour across sign-up and email change, then lifts after an hour", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await postJson(context.app, "/v1/auth/sign-up", { email: newEmail, password })
    await requestChange(context, token, { newEmail, currentPassword: password })
    for (let index = 0; index < 3; index++) expect((await resend(context, token)).status).toBe(204)
    const sentBefore = context.recording.sentTo(newEmail).length

    const capped = await resend(context, token)

    expect(sentBefore).toBe(5)
    expect(capped.status).toBe(429)
    expect(await codeOf(capped)).toBe("too_many_attempts")
    expect(context.recording.sentTo(newEmail)).toHaveLength(sentBefore)
    expect(logged.mock.calls.some(([line]) => String(line).includes('"auth_throttled"') && String(line).includes("verification_send"))).toBe(true)
    context.advance(HOUR)
    expect((await resend(context, token)).status).toBe(204)
  })

  test("also caps the request itself at the send cap", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    for (let index = 0; index < 5; index++) {
      expect((await requestChange(context, token, { newEmail, currentPassword: password })).status).toBe(204)
    }

    const capped = await requestChange(context, token, { newEmail, currentPassword: password })

    expect(capped.status).toBe(429)
    expect(await codeOf(capped)).toBe("too_many_attempts")
  })

  test("returns 401 without a session", async () => {
    const context = setup()

    expect((await postJson(context.app, "/v1/users/me/email/resend", {})).status).toBe(401)
  })
})

describe("email change logs", () => {
  const lines = () => logged.mock.calls.map(([line]) => String(line))
  const events = (name: string) => lines().filter((line) => line.includes(`"${name}"`)).map((line) => JSON.parse(line))

  test("logs requested and changed with the user id only, and no line carries an email, a code or the password", async () => {
    const { context, token } = await pending()
    const code = latestCode(context)

    await confirm(context, token, code)

    for (const name of ["account_email_change_requested", "account_email_changed"]) {
      const [entry, ...rest] = events(name)
      expect(rest).toHaveLength(0)
      expect(Object.keys(entry ?? {})).toContain("user_id")
    }
    for (const line of lines()) {
      expect(line).not.toContain(email)
      expect(line).not.toContain(newEmail)
      expect(line).not.toContain(code)
      expect(line).not.toContain(password)
    }
  })

  test("logs account_email_change_failed with the reason incorrect, expired and taken", async () => {
    const { context, token } = await pending()
    const code = latestCode(context)
    await confirm(context, token, wrongCodeOf(code))
    context.advance(15 * MINUTE)
    await confirm(context, token, code)
    await requestChange(context, token, { newEmail, currentPassword: password })
    await signUpVerified(context.app, context.recording, newEmail)
    await confirm(context, token, latestCodeForChange(context))

    const reasons = events("account_email_change_failed").map((entry) => entry.reason)
    expect(reasons).toEqual(["incorrect", "expired", "taken"])
    for (const entry of events("account_email_change_failed")) expect(Object.keys(entry)).toContain("user_id")
    for (const line of lines()) {
      expect(line).not.toContain(newEmail)
      expect(line).not.toContain(code)
    }
  })
})

// The code of the email-change mail, which carries the "ask to change" line, not the sign-up one.
const latestCodeForChange = (context: Context) =>
  codeFrom(context.recording.sentTo(newEmail).filter((message) => message.template === "email-change-code").at(-1))
