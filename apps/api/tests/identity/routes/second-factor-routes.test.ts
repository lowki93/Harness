import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SECOND_FACTOR_LIFETIME_MS } from "../../../src/identity/domain/second-factor"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import {
  HandoffCodeResponse,
  PasskeyAuthenticationOptions,
  SecondFactorRequiredResponse,
} from "../../../src/identity/routes/second-factor-routes"
import { PasskeyListResponse } from "../../../src/identity/routes/passkey-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createFakePasskeyVerifier, fakeAssertion } from "../../shared/fakes/fake-passkey-verifier"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson, signUpVerified } from "../services/support"

const email = "ada@example.com"
const password = "correct horse"
const credentialId = "credential-1"

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const verifier = createFakePasskeyVerifier()
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    passkeyVerifier: verifier,
    mailer: recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return {
    app,
    recording,
    repositories,
    verifier,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

type Context = ReturnType<typeof setup>

const errorCode = async (response: Response) => ErrorResponse.parse(await response.json()).code

// Signs up, gives the User a passkey in the repository and answers the first session's token and id.
const withPasskey = async (context: Context) => {
  const session = await signUpVerified(context.app, context.recording)
  const user = await context.repositories.userRepository.findByEmail(email)
  if (user === undefined) throw new Error("unexpected")
  await context.repositories.passkeyRepository.create({
    userId: user.id,
    credentialId,
    publicKey: "cHVibGljLWtleQ",
    counter: 0,
    transports: ["internal"],
    name: "Chrome on macOS",
    now: new Date("2026-01-01T00:00:00Z"),
  })
  return session
}

// Passes the password step: the token of the pending second factor.
const passPassword = async (context: Context) => {
  const response = await postJson(context.app, "/v1/auth/log-in", { email, password })
  expect(response.status).toBe(202)
  return SecondFactorRequiredResponse.parse(await response.json()).secondFactorToken
}

const askOptions = async (context: Context, secondFactorToken: string) =>
  postJson(context.app, "/v1/auth/second-factor/passkey/options", { secondFactorToken })

const assertion = async (context: Context, secondFactorToken: string, overrides: { valid?: boolean } = {}) => {
  const options = PasskeyAuthenticationOptions.parse(await (await askOptions(context, secondFactorToken)).json())
  return fakeAssertion(options.challenge, credentialId, overrides)
}

// The new-sign-in emails the notifications context sent: one per session a second factor opened.
const newSignIns = (context: Context) => context.recording.notificationEmails.filter((message) => message.template === "new-sign-in")

const emailCodeOf = (context: Context) =>
  codeFrom(context.recording.sentTo(email).filter((message) => message.template === "second-factor-code").at(-1))

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/auth/log-in for a User with passkeys", () => {
  test("answers 202 with a second-factor token, no cookie and no new-sign-in notice", async () => {
    const context = setup()
    await withPasskey(context)
    const noticesBefore = newSignIns(context).length

    const response = await postJson(context.app, "/v1/auth/log-in", { email, password })

    expect(response.status).toBe(202)
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(SecondFactorRequiredResponse.parse(await response.json()).secondFactorToken.length).toBeGreaterThan(0)
    expect(newSignIns(context)).toHaveLength(noticesBefore)
  })

  test("a wrong password answers the same 401 body as for a User without passkeys", async () => {
    const withKey = setup()
    await withPasskey(withKey)
    const without = setup()
    await signUpVerified(without.app, without.recording)

    const first = await postJson(withKey.app, "/v1/auth/log-in", { email, password: "wrong horse" })
    const second = await postJson(without.app, "/v1/auth/log-in", { email, password: "wrong horse" })

    expect(first.status).toBe(401)
    expect(second.status).toBe(401)
    expect(await first.json()).toEqual(await second.json())
  })

  test("a User without passkeys still gets 200 and a session", async () => {
    const context = setup()
    await signUpVerified(context.app, context.recording)

    const response = await postJson(context.app, "/v1/auth/log-in", { email, password })

    expect(response.status).toBe(200)
    expect(response.headers.get("set-cookie")).toContain("harness_session=")
  })
})

describe("POST /v1/auth/second-factor/passkey/options", () => {
  test("answers 200 with options that allow the User's passkeys", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)

    const response = await askOptions(context, token)

    expect(response.status).toBe(200)
    expect(PasskeyAuthenticationOptions.parse(await response.json()).allowCredentials).toEqual([{ id: credentialId, type: "public-key" }])
  })

  test("answers 400 code_expired for an unknown token", async () => {
    const context = setup()

    const response = await askOptions(context, "nope")

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("code_expired")
  })

  test("answers 400 invalid_input without a token", async () => {
    const context = setup()

    const response = await postJson(context.app, "/v1/auth/second-factor/passkey/options", {})

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("invalid_input")
  })
})

describe("POST /v1/auth/second-factor/passkey", () => {
  test("a verified assertion answers 200 with the session and its cookie, tells the new sign-in and records the use", async () => {
    const context = setup()
    const first = await withPasskey(context)
    const token = await passPassword(context)
    const noticesBefore = newSignIns(context).length

    const response = await postJson(context.app, "/v1/auth/second-factor/passkey", {
      secondFactorToken: token,
      response: await assertion(context, token),
    })

    expect(response.status).toBe(200)
    expect(response.headers.get("set-cookie")).toContain("harness_session=")
    const session = SessionResponse.parse(await response.json())
    expect(session.email).toBe(email)
    expect(newSignIns(context)).toHaveLength(noticesBefore + 1)
    const listed = await context.app.request("/v1/users/me/passkeys", { headers: { authorization: `Bearer ${session.token}` } })
    expect(PasskeyListResponse.parse(await listed.json()).passkeys[0]?.lastUsedAt).toBe("2026-01-01T00:00:00.000Z")
    expect(session.token).not.toBe(first.token)
  })

  test("a rejected assertion answers 400 passkey_rejected and the step survives", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)

    const rejected = await postJson(context.app, "/v1/auth/second-factor/passkey", {
      secondFactorToken: token,
      response: await assertion(context, token, { valid: false }),
    })

    expect(rejected.status).toBe(400)
    expect(await errorCode(rejected)).toBe("passkey_rejected")
    const retried = await postJson(context.app, "/v1/auth/second-factor/passkey", {
      secondFactorToken: token,
      response: await assertion(context, token),
    })
    expect(retried.status).toBe(200)
  })

  test("with handoff answers 200 with a handoff code and no session", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    const noticesBefore = newSignIns(context).length

    const response = await postJson(context.app, "/v1/auth/second-factor/passkey", {
      secondFactorToken: token,
      response: await assertion(context, token),
      handoff: true,
    })

    expect(response.status).toBe(200)
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(HandoffCodeResponse.parse(await response.json()).handoffCode.length).toBeGreaterThan(0)
    expect(newSignIns(context)).toHaveLength(noticesBefore)
  })

  test("answers 400 code_expired after five minutes", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    const response = await assertion(context, token)
    context.advance(SECOND_FACTOR_LIFETIME_MS)

    const answer = await postJson(context.app, "/v1/auth/second-factor/passkey", { secondFactorToken: token, response })

    expect(answer.status).toBe(400)
    expect(await errorCode(answer)).toBe("code_expired")
  })

  test("answers 400 invalid_input for a malformed assertion", async () => {
    const context = setup()

    const response = await postJson(context.app, "/v1/auth/second-factor/passkey", { secondFactorToken: "t", response: { id: "x" } })

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("invalid_input")
  })
})

describe("POST /v1/auth/second-factor/handoff", () => {
  const handoffCodeOf = async (context: Context, token: string) => {
    const response = await postJson(context.app, "/v1/auth/second-factor/passkey", {
      secondFactorToken: token,
      response: await assertion(context, token),
      handoff: true,
    })
    return HandoffCodeResponse.parse(await response.json()).handoffCode
  }

  test("the token and code answer 200 with the app's session, once, and set no cookie", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    const handoffCode = await handoffCodeOf(context, token)

    const response = await context.app.request("/v1/auth/second-factor/handoff", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "Harness-iOS/1.0 (iPhone)" },
      body: JSON.stringify({ secondFactorToken: token, handoffCode }),
    })

    expect(response.status).toBe(200)
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(SessionResponse.parse(await response.json()).email).toBe(email)
    expect(newSignIns(context).at(-1)?.variables).toMatchObject({ deviceLabel: "Harness app on iPhone" })
    const reused = await postJson(context.app, "/v1/auth/second-factor/handoff", { secondFactorToken: token, handoffCode })
    expect(reused.status).toBe(400)
    expect(await errorCode(reused)).toBe("code_expired")
  })

  test("a wrong code answers 400 code_expired", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    await handoffCodeOf(context, token)

    const response = await postJson(context.app, "/v1/auth/second-factor/handoff", { secondFactorToken: token, handoffCode: "wrong" })

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("code_expired")
  })

  test("answers 400 invalid_input without a code", async () => {
    const context = setup()

    const response = await postJson(context.app, "/v1/auth/second-factor/handoff", { secondFactorToken: "t" })

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("invalid_input")
  })
})

describe("POST /v1/auth/second-factor/email-code", () => {
  test("answers 204 and emails a six-digit code", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)

    const response = await postJson(context.app, "/v1/auth/second-factor/email-code", { secondFactorToken: token })

    expect(response.status).toBe(204)
    expect(emailCodeOf(context)).toMatch(/^\d{6}$/)
  })

  test("answers 400 code_expired for an unknown token", async () => {
    const context = setup()

    const response = await postJson(context.app, "/v1/auth/second-factor/email-code", { secondFactorToken: "nope" })

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("code_expired")
  })

  test("answers 429 too_many_attempts once the hourly cap of sends is reached", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)

    let status = 0
    for (let send = 0; send < 8; send += 1) {
      const response = await postJson(context.app, "/v1/auth/second-factor/email-code", { secondFactorToken: token })
      status = response.status
    }

    expect(status).toBe(429)
  })
})

describe("POST /v1/auth/second-factor/email-code/verify", () => {
  const sendCode = async (context: Context, token: string) => {
    await postJson(context.app, "/v1/auth/second-factor/email-code", { secondFactorToken: token })
    return emailCodeOf(context)
  }
  const verify = (context: Context, secondFactorToken: string, code: string) =>
    postJson(context.app, "/v1/auth/second-factor/email-code/verify", { secondFactorToken, code })

  test("the right code answers 200 with the session and its cookie, sends the backup-code notice and keeps the passkeys", async () => {
    const context = setup()
    const first = await withPasskey(context)
    const token = await passPassword(context)
    const code = await sendCode(context, token)

    const response = await verify(context, token, code)

    expect(response.status).toBe(200)
    expect(response.headers.get("set-cookie")).toContain("harness_session=")
    const session = SessionResponse.parse(await response.json())
    expect(context.recording.sentTo(email).at(-1)?.template).toBe("backup-code-sign-in")
    const listed = await context.app.request("/v1/users/me/passkeys", { headers: { authorization: `Bearer ${first.token}` } })
    expect(PasskeyListResponse.parse(await listed.json()).passkeys).toHaveLength(1)
    expect(session.email).toBe(email)
  })

  test("a wrong code answers 400 incorrect_code", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    const code = await sendCode(context, token)

    const response = await verify(context, token, code === "000000" ? "111111" : "000000")

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("incorrect_code")
  })

  test("the fifth wrong code answers 400 code_expired and the step is over", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    const code = await sendCode(context, token)
    const wrong = code === "000000" ? "111111" : "000000"
    for (let attempt = 0; attempt < 4; attempt += 1) await verify(context, token, wrong)

    const fifth = await verify(context, token, wrong)
    const afterwards = await verify(context, token, code)

    expect(await errorCode(fifth)).toBe("code_expired")
    expect(afterwards.status).toBe(400)
    expect(await errorCode(afterwards)).toBe("code_expired")
  })

  test("answers 400 code_expired after five minutes", async () => {
    const context = setup()
    await withPasskey(context)
    const token = await passPassword(context)
    const code = await sendCode(context, token)
    context.advance(SECOND_FACTOR_LIFETIME_MS)

    const response = await verify(context, token, code)

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("code_expired")
  })

  test.each([["12345"], ["1234567"], ["abcdef"]])("answers 400 invalid_input for the code %j", async (code) => {
    const context = setup()

    const response = await verify(context, "token", code)

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe("invalid_input")
  })
})
