import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createPasswordResetService } from "../../../src/identity/services/password-reset-service"
import type { PasswordResetRepository } from "../../../src/identity/repositories/password-reset-repository"
import { appBaseUrl, codeFrom, credentials, setup, source } from "./support"

const HOUR = 60 * 60 * 1000
const email = credentials.email
const newPassword = "battery staple"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const wrongCodeOf = (code: string) => (code === "000000" ? "111111" : "000000")

// The service over the shared in-memory repositories; `wrapResets` swaps a repository behaviour for one test.
const build = (wrapResets: (inner: PasswordResetRepository) => PasswordResetRepository = (inner) => inner) => {
  const context = setup()
  const resets = wrapResets(context.passwordResetRepository)
  const service = createPasswordResetService({
    users: context.userRepository,
    passkeys: context.passkeyRepository,
    resets,
    sessionService: context.sessionService,
    verification: context.verification,
    mailer: context.mailer,
    now: context.now,
    appBaseUrl,
    profileEvents: context.profileEvents.events,
    notifier: context.notifier,
  })
  const resetMails = (to = email) => context.sentTo(to).filter((message) => message.template === "password-reset-code")
  return { ...context, service, resets, resetMails }
}

describe("PasswordResetService.request", () => {
  test("for a known email saves the reset, cancels the pending verification, mails one code and returns a token", async () => {
    const { service, userService, resetMails, sessionService } = build()
    const signedUp = await userService.signUp({ ...credentials, source })
    if (!signedUp.ok) throw new Error("unexpected")

    const result = await service.request({ email, source })

    if (!result.ok) throw new Error("unexpected")
    expect(result.resetToken.length).toBeGreaterThan(0)
    expect(resetMails()).toHaveLength(1)
    // The sign-up code was cancelled: verifying with it no longer works.
    const verified = await sessionService.verify({ verificationToken: signedUp.verificationToken, code: "000000" })
    expect(verified.ok).toBe(false)
    const confirmed = await service.confirm({
      resetToken: result.resetToken,
      code: codeFrom(resetMails().at(-1)),
      newPassword,
      source,
    })
    expect(confirmed.ok).toBe(true)
  })

  test("for an unknown email saves nothing, mails nothing and still returns a token", async () => {
    const { service, sent } = build()

    const result = await service.request({ email: "nobody@example.com", source })

    if (!result.ok) throw new Error("unexpected")
    expect(result.resetToken.length).toBeGreaterThan(0)
    expect(sent).toHaveLength(0)
    const confirmed = await service.confirm({ resetToken: result.resetToken, code: "123456", newPassword, source })
    expect(confirmed).toEqual({ ok: false, code: "incorrect_code" })
  })

  test("answers too_many_attempts past the 5 sends per address per hour", async () => {
    const { service, advance } = build()
    for (let send = 0; send < 5; send++) expect((await service.request({ email, source })).ok).toBe(true)

    expect(await service.request({ email, source })).toEqual({ ok: false, code: "too_many_attempts" })
    advance(HOUR)
    expect((await service.request({ email, source })).ok).toBe(true)
  })
})

describe("PasswordResetService.confirm", () => {
  const requested = async (context: ReturnType<typeof build>) => {
    await context.signUpAndVerify()
    const result = await context.service.request({ email, source })
    if (!result.ok) throw new Error("unexpected")
    return { resetToken: result.resetToken, code: codeFrom(context.resetMails().at(-1)) }
  }

  test("answers incorrect_code for an unknown token", async () => {
    const { service } = build()

    expect(await service.confirm({ resetToken: "nope", code: "123456", newPassword, source })).toEqual({
      ok: false,
      code: "incorrect_code",
    })
  })

  test("signing in after the reset notifies one new sign-in for the new session with its Device label and time", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)
    context.advance(60 * 1000)

    const result = await context.service.confirm({ resetToken, code, newPassword, source, deviceLabel: "Firefox on Linux" })

    if (!result.ok) throw new Error("unexpected")
    const opened = await context.sessionService.authenticate(result.token)
    if (!opened.ok) throw new Error("unexpected")
    expect(context.signedInNotices).toEqual([
      {
        userId: opened.session.userId,
        email,
        sessionId: opened.session.sessionId,
        deviceLabel: "Firefox on Linux",
        at: context.now(),
      },
    ])
  })

  test("for a User with passkeys sets the password, ends every session, opens none and tells no new sign-in", async () => {
    const context = build()
    const { userId } = await context.signUpWithPasskey()
    const reset = await context.service.request({ email, source })
    if (!reset.ok) throw new Error("unexpected")
    const code = codeFrom(context.resetMails().at(-1))
    const noticesBefore = context.signedInNotices.length

    const result = await context.service.confirm({ resetToken: reset.resetToken, code, newPassword, source, deviceLabel: "Firefox on Linux" })

    expect(result).toEqual({ ok: true, status: "password_changed", email })
    expect(await context.sessionRepository.listActive(userId, new Date(0))).toEqual([])
    expect(context.signedInNotices).toHaveLength(noticesBefore)
    expect(context.sentTo(email).at(-1)?.template).toBe("password-changed")
    expect(await context.sessionService.logIn({ email, password: newPassword })).toMatchObject({ ok: true, status: "second_factor_required" })
  })

  test("for a User with passkeys lifts the log-in lock like any reset", async () => {
    const context = build()
    await context.signUpWithPasskey()
    const reset = await context.service.request({ email, source })
    if (!reset.ok) throw new Error("unexpected")
    for (let attempt = 0; attempt < 5; attempt++) await context.sessionService.logIn({ email, password: "wrong horse" })

    await context.service.confirm({ resetToken: reset.resetToken, code: codeFrom(context.resetMails().at(-1)), newPassword, source })

    expect(await context.sessionService.logIn({ email, password: newPassword })).toMatchObject({ ok: true })
  })

  test("a second-factor step pending before the reset dies with the old password", async () => {
    const context = build()
    await context.signUpWithPasskey()
    const pending = await context.sessionService.logIn(credentials)
    if (!pending.ok || pending.status !== "second_factor_required") throw new Error("unexpected")
    const reset = await context.service.request({ email, source })
    if (!reset.ok) throw new Error("unexpected")

    await context.service.confirm({ resetToken: reset.resetToken, code: codeFrom(context.resetMails().at(-1)), newPassword, source })

    expect(await context.secondFactorService.passkeyOptions({ secondFactorToken: pending.secondFactorToken })).toEqual({
      ok: false,
      code: "code_expired",
    })
  })

  test("a failed confirm notifies nothing", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)

    await context.service.confirm({ resetToken, code: wrongCodeOf(code), newPassword, source })

    expect(context.signedInNotices).toHaveLength(0)
  })

  test("answers code_expired when the code is unusable", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)
    context.advance(15 * 60 * 1000)

    expect(await context.service.confirm({ resetToken, code, newPassword, source })).toEqual({
      ok: false,
      code: "code_expired",
    })
  })

  test("answers incorrect_code for a wrong code and leaves the password and sessions alone", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)

    const result = await context.service.confirm({ resetToken, code: wrongCodeOf(code), newPassword, source })

    expect(result).toEqual({ ok: false, code: "incorrect_code" })
    expect((await context.sessionService.logIn(credentials)).ok).toBe(true)
  })

  test("answers incorrect_code with no session and no mail when the consume loses the race", async () => {
    const context = build((inner) => ({ ...inner, consume: async () => undefined }))
    const { resetToken, code } = await requested(context)
    const mailBefore = context.sent.length

    const result = await context.service.confirm({ resetToken, code, newPassword, source })

    expect(result).toEqual({ ok: false, code: "incorrect_code" })
    expect(context.sent).toHaveLength(mailBefore)
    expect((await context.sessionService.logIn({ email, password: newPassword })).ok).toBe(false)
  })

  test("on success opens a session, lifts the log-in lock and mails the password-changed notice", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)
    for (let attempt = 0; attempt < 5; attempt++) {
      await context.sessionService.logIn({ email, password: "wrong horse" })
    }
    expect(await context.sessionService.logIn(credentials)).toEqual({ ok: false, code: "too_many_attempts" })

    const result = await context.service.confirm({ resetToken, code, newPassword, source })

    if (!result.ok) throw new Error("unexpected")
    expect(result.email).toBe(email)
    expect(await context.sessionService.authenticate(result.token)).toMatchObject({ ok: true, session: { email } })
    expect(context.sent.at(-1)?.template).toBe("password-changed")
    expect((await context.sessionService.logIn({ email, password: newPassword })).ok).toBe(true)
  })
})

describe("PasswordResetService.confirm live stream closing", () => {
  const requested = async (context: ReturnType<typeof build>) => {
    await context.signUpAndVerify()
    const result = await context.service.request({ email, source })
    if (!result.ok) throw new Error("unexpected")
    return { resetToken: result.resetToken, code: codeFrom(context.resetMails().at(-1)) }
  }

  test("closes every stream of the user after a successful reset", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)
    const user = await context.userRepository.findByEmail(email)

    await context.service.confirm({ resetToken, code, newPassword, source })

    expect(context.profileEvents.closed).toEqual([{ userId: user?.id ?? "", scope: { kind: "all" } }])
  })

  test("closes nothing when the code is wrong", async () => {
    const context = build()
    const { resetToken, code } = await requested(context)

    await context.service.confirm({ resetToken, code: wrongCodeOf(code), newPassword, source })

    expect(context.profileEvents.closed).toEqual([])
  })
})
