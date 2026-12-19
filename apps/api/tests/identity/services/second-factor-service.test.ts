import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { SECOND_FACTOR_LIFETIME_MS } from "../../../src/identity/domain/second-factor"
import { fakeAssertion } from "../../shared/fakes/fake-passkey-verifier"
import { appBaseUrl, codeFrom, credentials, passkeyCredentialId, setup } from "./support"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const loggedLines = () => logged.mock.calls.map((call) => String(call[0]))
const wrongCodeOf = (code: string) => (code === "000000" ? "111111" : "000000")

// A verified User with one passkey who has passed the password: the context and the token of the pending step.
const atSecondFactor = async () => {
  const context = setup()
  const { userId, passkey } = await context.signUpWithPasskey()
  const result = await context.sessionService.logIn(credentials, "Safari on iOS")
  if (!result.ok || result.status !== "second_factor_required") throw new Error("expected a second-factor step")
  const secondFactorToken = result.secondFactorToken
  const options = async () => {
    const answered = await context.secondFactorService.passkeyOptions({ secondFactorToken })
    if (!answered.ok) throw new Error(`options failed: ${answered.code}`)
    return answered.options
  }
  // The "browser" signs the challenge of the latest options call.
  const assert = async (overrides: { valid?: boolean; credentialId?: string } = {}) => {
    const { challenge } = await options()
    return fakeAssertion(challenge, overrides.credentialId ?? passkeyCredentialId, overrides)
  }
  const emailCode = () => codeFrom(context.sentTo(credentials.email).filter((message) => message.template === "second-factor-code").at(-1))
  return { ...context, userId, passkey, secondFactorToken, options, assert, emailCode }
}

describe("SecondFactorService.passkeyOptions", () => {
  test("asks the verifier for the User's passkeys on the RP of the web origin", async () => {
    const { options, verifier } = await atSecondFactor()

    const answered = await options()

    expect(answered.allowCredentials).toEqual([{ id: passkeyCredentialId, type: "public-key" }])
    expect(verifier.calls.authenticationOptions.map(({ rpId, allow }) => ({ rpId, ids: allow.map(({ id }) => id) }))).toEqual([
      { rpId: new URL(appBaseUrl).hostname, ids: [passkeyCredentialId] },
    ])
  })

  test("answers code_expired for an unknown token", async () => {
    const { secondFactorService } = await atSecondFactor()

    expect(await secondFactorService.passkeyOptions({ secondFactorToken: "nope" })).toEqual({ ok: false, code: "code_expired" })
  })
})

describe("SecondFactorService.passkey", () => {
  test("a verified assertion opens a session, tells the new sign-in and records the use", async () => {
    const { secondFactorService, secondFactorToken, assert, sessionService, signedInNotices, passkeyRepository, userId, now } = await atSecondFactor()

    const result = await secondFactorService.passkey({ secondFactorToken, response: await assert(), deviceLabel: "Safari on iOS" })

    if (!result.ok || result.status !== "signed_in") throw new Error("unexpected")
    expect(result.email).toBe(credentials.email)
    expect(await sessionService.authenticate(result.token)).toMatchObject({ ok: true, session: { userId } })
    expect(signedInNotices.at(-1)).toMatchObject({ userId, deviceLabel: "Safari on iOS", email: credentials.email })
    expect(await passkeyRepository.listByUserId(userId)).toMatchObject([{ counter: 5, lastUsedAt: now() }])
  })

  test("hands the verifier the stored credential, the challenge, the origin and the RP ID", async () => {
    const { secondFactorService, secondFactorToken, assert, verifier } = await atSecondFactor()
    const response = await assert()

    await secondFactorService.passkey({ secondFactorToken, response })

    expect(verifier.calls.verifyAuthentication).toEqual([
      { challenge: verifier.lastChallenge(), origin: appBaseUrl, rpId: new URL(appBaseUrl).hostname, credentialId: passkeyCredentialId },
    ])
  })

  test("opens no session before the assertion", async () => {
    const { signedInNotices } = await atSecondFactor()

    expect(signedInNotices).toHaveLength(0)
  })

  test("the step is spent by a session: the same assertion cannot be used twice", async () => {
    const { secondFactorService, secondFactorToken, assert } = await atSecondFactor()
    const response = await assert()
    await secondFactorService.passkey({ secondFactorToken, response })

    expect(await secondFactorService.passkey({ secondFactorToken, response })).toEqual({ ok: false, code: "code_expired" })
  })

  test("a rejected assertion keeps the step, and options can be fetched again", async () => {
    const { secondFactorService, secondFactorToken, assert, signedInNotices } = await atSecondFactor()

    const rejected = await secondFactorService.passkey({ secondFactorToken, response: await assert({ valid: false }) })

    expect(rejected).toEqual({ ok: false, code: "passkey_rejected" })
    const retried = await secondFactorService.passkey({ secondFactorToken, response: await assert() })
    expect(retried).toMatchObject({ ok: true, status: "signed_in" })
    expect(signedInNotices).toHaveLength(1)
  })

  test("one challenge serves one assertion: a rejected one needs fresh options", async () => {
    const { secondFactorService, secondFactorToken, assert } = await atSecondFactor()
    const response = await assert()
    await secondFactorService.passkey({ secondFactorToken, response: { ...response, response: { ...response.response, signature: "invalid" } } })

    expect(await secondFactorService.passkey({ secondFactorToken, response })).toEqual({ ok: false, code: "passkey_rejected" })
  })

  test("an assertion before any options is rejected", async () => {
    const { secondFactorService, secondFactorToken } = await atSecondFactor()

    const result = await secondFactorService.passkey({ secondFactorToken, response: fakeAssertion("challenge", passkeyCredentialId) })

    expect(result).toEqual({ ok: false, code: "passkey_rejected" })
  })

  test("an assertion from a credential the User does not hold is rejected", async () => {
    const { secondFactorService, secondFactorToken, assert } = await atSecondFactor()

    const result = await secondFactorService.passkey({ secondFactorToken, response: await assert({ credentialId: "someone-elses" }) })

    expect(result).toEqual({ ok: false, code: "passkey_rejected" })
  })

  test("another User's registered passkey is rejected on this User's step, which survives without a session", async () => {
    const { secondFactorService, secondFactorToken, assert, signUpAndVerify, sessionService, passkeyRepository, signedInNotices, now } = await atSecondFactor()
    const other = await signUpAndVerify({ email: "grace@example.com", password: "another horse" })
    const authenticated = await sessionService.authenticate(other.token)
    if (!authenticated.ok) throw new Error("no session for the other User")
    const otherUserId = authenticated.session.userId
    const created = await passkeyRepository.create({
      userId: otherUserId,
      credentialId: "credential-b",
      publicKey: "b3RoZXI",
      counter: 1,
      transports: ["internal"],
      name: "Other",
      now: now(),
    })
    if (created === "credential_taken") throw new Error("credential taken")

    const stolen = await secondFactorService.passkey({ secondFactorToken, response: await assert({ credentialId: "credential-b" }) })

    expect(stolen).toEqual({ ok: false, code: "passkey_rejected" })
    expect(signedInNotices).toHaveLength(0)
    expect(await secondFactorService.passkey({ secondFactorToken, response: await assert() })).toMatchObject({ ok: true, status: "signed_in" })
  })

  test("answers code_expired for an unknown token", async () => {
    const { secondFactorService } = await atSecondFactor()

    const result = await secondFactorService.passkey({ secondFactorToken: "nope", response: fakeAssertion("c", passkeyCredentialId) })

    expect(result).toEqual({ ok: false, code: "code_expired" })
  })

  test("with handoff answers a one-time code and opens no session", async () => {
    const { secondFactorService, secondFactorToken, assert, signedInNotices, passkeyRepository, userId } = await atSecondFactor()

    const result = await secondFactorService.passkey({ secondFactorToken, response: await assert(), handoff: true })

    if (!result.ok || result.status !== "handoff") throw new Error("unexpected")
    expect(result.handoffCode.length).toBeGreaterThanOrEqual(32)
    expect(signedInNotices).toHaveLength(0)
    expect(await passkeyRepository.listByUserId(userId)).toMatchObject([{ counter: 5 }])
  })
})

describe("SecondFactorService.handoff", () => {
  const withHandoffCode = async () => {
    const context = await atSecondFactor()
    const result = await context.secondFactorService.passkey({ secondFactorToken: context.secondFactorToken, response: await context.assert(), handoff: true })
    if (!result.ok || result.status !== "handoff") throw new Error("unexpected")
    return { ...context, handoffCode: result.handoffCode }
  }

  test("the right token and code open the session of the app, once", async () => {
    const { secondFactorService, secondFactorToken, handoffCode, sessionService, signedInNotices, userId } = await withHandoffCode()

    const result = await secondFactorService.handoff({ secondFactorToken, handoffCode, deviceLabel: "Harness on iPhone" })

    if (!result.ok) throw new Error("unexpected")
    expect(await sessionService.authenticate(result.token)).toMatchObject({ ok: true, session: { userId, deviceLabel: "Harness on iPhone" } })
    expect(signedInNotices.at(-1)).toMatchObject({ userId, deviceLabel: "Harness on iPhone" })
    expect(await secondFactorService.handoff({ secondFactorToken, handoffCode })).toEqual({ ok: false, code: "code_expired" })
  })

  test("a wrong code answers code_expired and leaves the right one usable", async () => {
    const { secondFactorService, secondFactorToken, handoffCode } = await withHandoffCode()

    expect(await secondFactorService.handoff({ secondFactorToken, handoffCode: "wrong" })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.handoff({ secondFactorToken, handoffCode })).toMatchObject({ ok: true })
  })

  test("the code is useless without the token", async () => {
    const { secondFactorService, handoffCode } = await withHandoffCode()

    expect(await secondFactorService.handoff({ secondFactorToken: "other-token", handoffCode })).toEqual({ ok: false, code: "code_expired" })
  })

  test("a step with no handoff code cannot be exchanged", async () => {
    const { secondFactorService, secondFactorToken } = await atSecondFactor()

    expect(await secondFactorService.handoff({ secondFactorToken, handoffCode: "anything" })).toEqual({ ok: false, code: "code_expired" })
  })

  test("expires with the step", async () => {
    const { secondFactorService, secondFactorToken, handoffCode, advance } = await withHandoffCode()
    advance(SECOND_FACTOR_LIFETIME_MS)

    expect(await secondFactorService.handoff({ secondFactorToken, handoffCode })).toEqual({ ok: false, code: "code_expired" })
  })
})

describe("SecondFactorService email code", () => {
  test("sends a six-digit second-factor-code to the User's address", async () => {
    const { secondFactorService, secondFactorToken, sentTo } = await atSecondFactor()

    expect(await secondFactorService.sendEmailCode({ secondFactorToken })).toEqual({ ok: true })

    const mail = sentTo(credentials.email).at(-1)
    expect(mail?.template).toBe("second-factor-code")
    expect(codeFrom(mail)).toMatch(/^\d{6}$/)
  })

  test("the right code opens a session, tells the new sign-in and the backup-code notice, and leaves the passkeys", async () => {
    const { secondFactorService, secondFactorToken, emailCode, sessionService, signedInNotices, sentTo, passkeyRepository, userId, passkey } =
      await atSecondFactor()
    await secondFactorService.sendEmailCode({ secondFactorToken })

    const result = await secondFactorService.verifyEmailCode({ secondFactorToken, code: emailCode(), deviceLabel: "Firefox on Linux" })

    if (!result.ok) throw new Error("unexpected")
    expect(await sessionService.authenticate(result.token)).toMatchObject({ ok: true, session: { userId } })
    expect(signedInNotices.at(-1)).toMatchObject({ userId, deviceLabel: "Firefox on Linux" })
    const notice = sentTo(credentials.email).at(-1)
    expect(notice).toMatchObject({ template: "backup-code-sign-in", variables: { deviceLabel: "Firefox on Linux", signedInAt: "2026-01-01 00:00 UTC" } })
    expect(await passkeyRepository.listByUserId(userId)).toEqual([passkey])
  })

  test("a new code replaces the earlier one", async () => {
    const { secondFactorService, secondFactorToken, emailCode } = await atSecondFactor()
    await secondFactorService.sendEmailCode({ secondFactorToken })
    const first = emailCode()
    await secondFactorService.sendEmailCode({ secondFactorToken })
    // Two draws can collide: only a distinct earlier code can show the replacement.
    if (first === emailCode()) return

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: first })).toEqual({ ok: false, code: "incorrect_code" })
    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: emailCode() })).toMatchObject({ ok: true })
  })

  test("a wrong code answers incorrect_code and keeps the step", async () => {
    const { secondFactorService, secondFactorToken, emailCode } = await atSecondFactor()
    await secondFactorService.sendEmailCode({ secondFactorToken })

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrongCodeOf(emailCode()) })).toEqual({ ok: false, code: "incorrect_code" })
    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: emailCode() })).toMatchObject({ ok: true })
  })

  test("the fifth wrong code ends the step: even the right code then answers code_expired", async () => {
    const { secondFactorService, secondFactorToken, emailCode, signedInNotices } = await atSecondFactor()
    await secondFactorService.sendEmailCode({ secondFactorToken })
    const wrong = wrongCodeOf(emailCode())
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrong })).toEqual({ ok: false, code: "incorrect_code" })
    }

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrong })).toEqual({ ok: false, code: "code_expired" })

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: emailCode() })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.passkeyOptions({ secondFactorToken })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.sendEmailCode({ secondFactorToken })).toEqual({ ok: false, code: "code_expired" })
    expect(signedInNotices).toHaveLength(0)
  })

  test("a code that was never sent is incorrect", async () => {
    const { secondFactorService, secondFactorToken } = await atSecondFactor()

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: "123456" })).toEqual({ ok: false, code: "incorrect_code" })
  })

  test("the right code works once", async () => {
    const { secondFactorService, secondFactorToken, emailCode } = await atSecondFactor()
    await secondFactorService.sendEmailCode({ secondFactorToken })
    const code = emailCode()
    await secondFactorService.verifyEmailCode({ secondFactorToken, code })

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code })).toEqual({ ok: false, code: "code_expired" })
  })

  test("answers code_expired for an unknown token", async () => {
    const { secondFactorService } = await atSecondFactor()

    expect(await secondFactorService.sendEmailCode({ secondFactorToken: "nope" })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.verifyEmailCode({ secondFactorToken: "nope", code: "123456" })).toEqual({ ok: false, code: "code_expired" })
  })

  test("a refused send keeps the earlier code valid and the attempts counted", async () => {
    const { secondFactorService, secondFactorToken, emailCode } = await atSecondFactor()
    let answer = await secondFactorService.sendEmailCode({ secondFactorToken })
    while (answer.ok) answer = await secondFactorService.sendEmailCode({ secondFactorToken })
    const delivered = emailCode()
    const wrong = wrongCodeOf(delivered)
    for (let attempt = 0; attempt < 3; attempt += 1) await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrong })

    expect(await secondFactorService.sendEmailCode({ secondFactorToken })).toEqual({ ok: false, code: "too_many_attempts" })

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrong })).toEqual({ ok: false, code: "incorrect_code" })
    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrong })).toEqual({ ok: false, code: "code_expired" })
  })

  test("a refused send does not replace the code that was mailed", async () => {
    const { secondFactorService, secondFactorToken, emailCode } = await atSecondFactor()
    let answer = await secondFactorService.sendEmailCode({ secondFactorToken })
    while (answer.ok) answer = await secondFactorService.sendEmailCode({ secondFactorToken })
    const delivered = emailCode()
    await secondFactorService.sendEmailCode({ secondFactorToken })

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: delivered })).toMatchObject({ ok: true })
  })

  test("resending codes cannot push the wrong codes of one step beyond five", async () => {
    const { secondFactorService, secondFactorToken, emailCode } = await atSecondFactor()
    await secondFactorService.sendEmailCode({ secondFactorToken })
    for (let attempt = 0; attempt < 3; attempt += 1) await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrongCodeOf(emailCode()) })
    await secondFactorService.sendEmailCode({ secondFactorToken })

    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrongCodeOf(emailCode()) })).toEqual({ ok: false, code: "incorrect_code" })
    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrongCodeOf(emailCode()) })).toEqual({ ok: false, code: "code_expired" })
  })

  test("caps the codes sent to one address per hour", async () => {
    const { secondFactorService, secondFactorToken } = await atSecondFactor()

    const answers = []
    for (let send = 0; send < 8; send += 1) answers.push(await secondFactorService.sendEmailCode({ secondFactorToken }))

    expect(answers.at(-1)).toEqual({ ok: false, code: "too_many_attempts" })
    expect(answers[0]).toEqual({ ok: true })
  })
})

describe("SecondFactorService expiry", () => {
  test("after five minutes every way through the step answers code_expired", async () => {
    const { secondFactorService, secondFactorToken, assert, emailCode, advance } = await atSecondFactor()
    const response = await assert()
    await secondFactorService.sendEmailCode({ secondFactorToken })
    const code = emailCode()

    advance(SECOND_FACTOR_LIFETIME_MS)

    expect(await secondFactorService.passkeyOptions({ secondFactorToken })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.passkey({ secondFactorToken, response })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.sendEmailCode({ secondFactorToken })).toEqual({ ok: false, code: "code_expired" })
    expect(await secondFactorService.verifyEmailCode({ secondFactorToken, code })).toEqual({ ok: false, code: "code_expired" })
  })

  test("still open just before five minutes", async () => {
    const { secondFactorService, secondFactorToken, assert, advance } = await atSecondFactor()
    const response = await assert()

    advance(SECOND_FACTOR_LIFETIME_MS - 1)

    expect(await secondFactorService.passkey({ secondFactorToken, response })).toMatchObject({ ok: true })
  })
})

describe("SecondFactorService logs", () => {
  test("outcomes are logged with no token, code, challenge or credential material", async () => {
    const { secondFactorService, secondFactorToken, assert, emailCode, verifier } = await atSecondFactor()
    const response = await assert({ valid: false })
    await secondFactorService.passkey({ secondFactorToken, response })
    await secondFactorService.sendEmailCode({ secondFactorToken })
    const code = emailCode()
    await secondFactorService.verifyEmailCode({ secondFactorToken, code: wrongCodeOf(code) })
    const good = await assert()
    const handoff = await secondFactorService.passkey({ secondFactorToken, response: good, handoff: true })
    if (!handoff.ok || handoff.status !== "handoff") throw new Error("unexpected")
    await secondFactorService.handoff({ secondFactorToken, handoffCode: handoff.handoffCode })

    const lines = loggedLines()
    expect(lines.some((line) => line.includes("second_factor"))).toBe(true)
    for (const secret of [secondFactorToken, code, handoff.handoffCode, verifier.lastChallenge(), passkeyCredentialId]) {
      expect(lines.filter((line) => line.includes(secret))).toEqual([])
    }
  })
})
