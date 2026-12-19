import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createSessionService } from "../../../src/identity/services/session-service"
import { createHash } from "node:crypto"
import { codeFrom, credentials, DAY, setup, source, start } from "./support"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const loggedLines = () => logged.mock.calls.map((call) => String(call[0]))

describe("SessionService.logIn", () => {
  test("opens a second session for the right password", async () => {
    const { signUpAndVerify, sessionService } = setup()
    await signUpAndVerify()

    const result = await sessionService.logIn(credentials)

    if (!result.ok || result.status !== "signed_in") throw new Error("unexpected")
    expect(result.email).toBe("ada@example.com")
    expect(await sessionService.authenticate(result.token)).toMatchObject({ ok: true, session: { email: "ada@example.com" } })
  })

  test("returns unauthenticated for a wrong password and for an unknown email", async () => {
    const { signUpAndVerify, sessionService } = setup()
    await signUpAndVerify()

    expect(await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })).toEqual({
      ok: false,
      code: "unauthenticated",
    })
    expect(await sessionService.logIn({ email: "nobody@example.com", password: "correct horse" })).toEqual({
      ok: false,
      code: "unauthenticated",
    })
  })

  test("returns too_many_attempts after 5 failures, even with the right password", async () => {
    const { signUpAndVerify, sessionService } = setup()
    await signUpAndVerify()
    for (let attempt = 0; attempt < 5; attempt++) {
      await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    }

    const result = await sessionService.logIn(credentials)

    expect(result).toEqual({ ok: false, code: "too_many_attempts" })
  })

  test("counts failures per normalised email", async () => {
    const { signUpAndVerify, sessionService } = setup()
    await signUpAndVerify()
    for (const email of ["ADA@example.com", " ada@example.com ", "Ada@Example.com", "ada@example.com", "ada@EXAMPLE.com"]) {
      await sessionService.logIn({ email, password: "wrong horse" })
    }

    expect(await sessionService.logIn(credentials)).toEqual({ ok: false, code: "too_many_attempts" })
  })

  test("does not count a log in that throws as a failure", async () => {
    const { userRepository, sessionRepository, verification, passkeyRepository, secondFactorRepository } = setup()
    let failing = false
    const sessionService = createSessionService({
      passkeys: passkeyRepository,
      secondFactorSteps: secondFactorRepository,
      users: {
        ...userRepository,
        findByEmail: (email) => (failing ? Promise.reject(new Error("repository down")) : userRepository.findByEmail(email)),
      },
      sessions: sessionRepository,
      verification,
      now: () => start,
    })
    failing = true
    for (let attempt = 0; attempt < 6; attempt++) {
      await expect(sessionService.logIn(credentials)).rejects.toThrow("repository down")
    }
    failing = false

    expect(await sessionService.logIn(credentials)).toEqual({ ok: false, code: "unauthenticated" })
  })
})

describe("SessionService.logIn racing a password change", () => {
  test("answers unauthenticated and opens no session when the password was replaced after it was checked", async () => {
    const { signUpAndVerify, userRepository, sessionRepository, verification, passkeyRepository, secondFactorRepository } = setup()
    await signUpAndVerify()
    const attempted: string[] = []
    const racing = createSessionService({
      passkeys: passkeyRepository,
      secondFactorSteps: secondFactorRepository,
      users: {
        ...userRepository,
        // The reset commits right after log in read the user: the hash it verifies against is already stale.
        findByEmail: async (email) => {
          const user = await userRepository.findByEmail(email)
          if (user !== undefined) {
            await userRepository.updatePassword({ id: user.id, currentHash: user.passwordHash, newHash: "replaced" })
          }
          return user
        },
      },
      sessions: {
        ...sessionRepository,
        create: (input) => {
          attempted.push(input.tokenHash)
          return sessionRepository.create(input)
        },
      },
      verification,
      now: () => start,
    })

    const result = await racing.logIn(credentials)

    expect(result).toEqual({ ok: false, code: "unauthenticated" })
    expect(attempted).toHaveLength(1)
    expect(await sessionRepository.findByTokenHash(attempted[0] ?? "")).toBeUndefined()
  })
})

describe("SessionService.authenticate", () => {
  test("returns unauthenticated for a missing or unknown token", async () => {
    const { sessionService } = setup()

    expect(await sessionService.authenticate(undefined)).toEqual({ ok: false, code: "unauthenticated" })
    expect(await sessionService.authenticate("nope")).toEqual({ ok: false, code: "unauthenticated" })
  })

  test("writes last_used_at at most once a day and reports the renewal", async () => {
    const { signUpAndVerify, sessionService, sessionRepository, advance } = setup()
    const signedUp = await signUpAndVerify()
        const tokenHash = createHash("sha256").update(signedUp.token).digest("hex")

    advance(DAY / 2)
    const sameDay = await sessionService.authenticate(signedUp.token)
    advance(DAY / 2)
    const nextDay = await sessionService.authenticate(signedUp.token)

    expect(sameDay).toMatchObject({ ok: true, session: { renewed: false } })
    expect(nextDay).toMatchObject({ ok: true, session: { renewed: true } })
    expect((await sessionRepository.findByTokenHash(tokenHash))?.lastUsedAt).toEqual(new Date(start.getTime() + DAY))
  })

  test("keeps a session alive while it is used within 30 days", async () => {
    const { signUpAndVerify, sessionService, advance } = setup()
    const signedUp = await signUpAndVerify()

    for (let step = 0; step < 4; step += 1) {
      advance(25 * DAY)
      expect(await sessionService.authenticate(signedUp.token)).toMatchObject({ ok: true, session: { email: "ada@example.com" } })
    }
  })

  test("returns session_expired after more than 30 days without use", async () => {
    const { signUpAndVerify, sessionService, advance } = setup()
    const signedUp = await signUpAndVerify()

    advance(30 * DAY + 1)

    expect(await sessionService.authenticate(signedUp.token)).toEqual({ ok: false, code: "session_expired" })
  })
})

describe("SessionService.logOut", () => {
  test("deletes only the named session", async () => {
    const { signUpAndVerify, sessionService } = setup()
    const first = await signUpAndVerify()
    const second = await sessionService.logIn(credentials)
    if (!second.ok || second.status !== "signed_in") throw new Error("unexpected")
    const session = await sessionService.authenticate(first.token)
    if (!session.ok) throw new Error("unexpected")

    await sessionService.logOut(session.session)

    expect(await sessionService.authenticate(first.token)).toEqual({ ok: false, code: "unauthenticated" })
    expect(await sessionService.authenticate(second.token)).toMatchObject({ ok: true, session: { email: "ada@example.com" } })
  })
})

describe("auth events logging", () => {
  test("logs one line per event with the user id and never the email, password, token or code", async () => {
    const { signUpAndVerify, sessionService } = setup()

    const signedUp = await signUpAndVerify()
    await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    await sessionService.logIn({ email: "nobody@example.com", password: "wrong horse" })
    const loggedIn = await sessionService.logIn(credentials)
    if (!loggedIn.ok || loggedIn.status !== "signed_in") throw new Error("unexpected")
    const session = await sessionService.authenticate(loggedIn.token)
    if (!session.ok) throw new Error("unexpected")
    await sessionService.logOut(session.session)

    const entries = loggedLines().map((line) => JSON.parse(line) as Record<string, string>)
    expect(entries.map((entry) => entry["message"])).toEqual([
      "auth_verification_sent",
      "auth_sign_up",
      "auth_verification_succeeded",
      "auth_log_in_failed",
      "auth_log_in_failed",
      "auth_log_in_succeeded",
      "auth_log_out",
    ])
    expect(entries[0]?.["user_id"]).toBe(session.session.userId)
    expect(entries[4]?.["user_id"]).toBeUndefined()
    const everything = loggedLines().join("\n")
    for (const secret of ["ada@example.com", "nobody@example.com", "correct horse", "wrong horse", signedUp.token, loggedIn.token]) {
      expect(everything).not.toContain(secret)
    }
  })
})

describe("SessionService.logIn for an unverified user", () => {
  test("returns verification_required with a new token and emails a new code, only after the right password", async () => {
    const { userService, sessionService, sentTo } = setup()
    await userService.signUp({ ...credentials, source })

    const wrong = await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    expect(wrong).toEqual({ ok: false, code: "unauthenticated" })
    expect(sentTo("ada@example.com")).toHaveLength(1)

    const result = await sessionService.logIn(credentials)

    expect(result).toMatchObject({ ok: true, status: "verification_required", email: "ada@example.com" })
    expect(sentTo("ada@example.com")).toHaveLength(2)
  })

  test("settles the throttle ticket as a success: it leaks no in-flight slot and clears earlier typos", async () => {
    const { userService, sessionService } = setup()
    await userService.signUp({ ...credentials, source })
    for (let attempt = 0; attempt < 3; attempt++) {
      await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    }
    expect(await sessionService.logIn(credentials)).toMatchObject({ status: "verification_required" })
    for (let attempt = 0; attempt < 4; attempt++) {
      await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    }

    // 4 failures plus a leaked slot or an uncleared typo would block this fifth attempt.
    expect(await sessionService.logIn(credentials)).toMatchObject({ ok: true, status: "verification_required" })
  })

  test("settles the ticket as a success when the send cap answers too_many_attempts", async () => {
    const { userService, sessionService } = setup()
    await userService.signUp({ ...credentials, source })
    for (let attempt = 0; attempt < 4; attempt++) await sessionService.logIn(credentials)

    expect(await sessionService.logIn(credentials)).toEqual({ ok: false, code: "too_many_attempts" })
    for (let attempt = 0; attempt < 4; attempt++) {
      await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    }

    expect(await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })).toEqual({
      ok: false,
      code: "unauthenticated",
    })
  })
})

describe("SessionService.logIn racing a re-sign-up", () => {
  test("the token it issues for the replaced password answers unauthenticated and the re-sign-up token still verifies", async () => {
    const harness = setup()
    await harness.userService.signUp({ ...credentials, source })
    const find = harness.userRepository.findByEmail
    let resignUp: Awaited<ReturnType<typeof harness.userService.signUp>> | undefined
    Object.assign(harness.userRepository, {
      findByEmail: async (email: string) => {
        const stale = await find(email)
        Object.assign(harness.userRepository, { findByEmail: find })
        resignUp = await harness.userService.signUp({ email, password: "another one1", source })
        return stale
      },
    })
    const sentBefore = harness.sent.length

    const loggedIn = await harness.sessionService.logIn(credentials)

    if (!loggedIn.ok || loggedIn.status !== "verification_required") throw new Error("unexpected")
    if (resignUp === undefined || !resignUp.ok) throw new Error("unexpected")
    const resignUpCode = codeFrom(harness.sent[sentBefore])
    const stale = await harness.sessionService.verify({ verificationToken: loggedIn.verificationToken, code: resignUpCode })
    const current = await harness.sessionService.verify({ verificationToken: resignUp.verificationToken, code: resignUpCode })
    expect(stale).toEqual({ ok: false, code: "unauthenticated" })
    expect(current.ok).toBe(true)
  })
})

describe("SessionService.verify against a password reset", () => {
  test("answers unauthenticated and opens no session when the password is replaced after the code is consumed", async () => {
    const harness = setup()
    const signedUp = await harness.userService.signUp({ ...credentials, source })
    if (!signedUp.ok) throw new Error("unexpected")
    const code = codeFrom(harness.sentTo(credentials.email).at(-1))
    const user = await harness.userRepository.findByEmail(credentials.email)
    if (user === undefined) throw new Error("unexpected")
    const attempted: string[] = []
    const sessionService = createSessionService({
      passkeys: harness.passkeyRepository,
      secondFactorSteps: harness.secondFactorRepository,
      users: harness.userRepository,
      sessions: {
        ...harness.sessionRepository,
        create: (input) => {
          attempted.push(input.tokenHash)
          return harness.sessionRepository.create(input)
        },
      },
      verification: {
        ...harness.verification,
        verify: async (input) => {
          const result = await harness.verification.verify(input)
          await harness.userRepository.updatePassword({
            id: user.id,
            currentHash: user.passwordHash,
            newHash: "replaced-by-a-reset",
          })
          return result
        },
      },
      now: harness.now,
    })

    const result = await sessionService.verify({ verificationToken: signedUp.verificationToken, code })

    expect(result).toEqual({ ok: false, code: "unauthenticated" })
    expect(attempted).toHaveLength(1)
    expect(await harness.sessionRepository.findByTokenHash(attempted[0] ?? "")).toBeUndefined()
  })
})

describe("SessionService live stream closing", () => {
  const twoSessions = async () => {
    const context = setup()
    const first = await context.signUpAndVerify()
    const second = await context.sessionService.logIn(credentials)
    if (!second.ok || second.status !== "signed_in") throw new Error("unexpected")
    const session = await context.sessionService.authenticate(first.token)
    const other = await context.sessionService.authenticate(second.token)
    if (!session.ok || !other.ok) throw new Error("unexpected")
    return { ...context, session: session.session, other: other.session }
  }

  test("revoke closes the streams of that session", async () => {
    const { sessionService, session, other, profileEvents } = await twoSessions()

    await sessionService.revoke(session, other.sessionId)

    expect(profileEvents.closed).toEqual([{ userId: session.userId, scope: { kind: "session", sessionId: other.sessionId } }])
  })

  test("revoke of an unknown session closes nothing", async () => {
    const { sessionService, session, profileEvents } = await twoSessions()

    await sessionService.revoke(session, "unknown")

    expect(profileEvents.closed).toEqual([])
  })

  test("revokeOthers closes every stream but the caller's", async () => {
    const { sessionService, session, profileEvents } = await twoSessions()

    await sessionService.revokeOthers(session)

    expect(profileEvents.closed).toEqual([{ userId: session.userId, scope: { kind: "others", keepSessionId: session.sessionId } }])
  })

  test("logOut closes the streams of the session", async () => {
    const { sessionService, session, profileEvents } = await twoSessions()

    await sessionService.logOut(session)

    expect(profileEvents.closed).toEqual([{ userId: session.userId, scope: { kind: "session", sessionId: session.sessionId } }])
  })

  test("a failing adapter is logged and the session is still ended", async () => {
    const { sessionService, session, profileEvents } = await twoSessions()
    profileEvents.failWith(new Error("hub down"))
    const failed = spyOn(console, "error").mockImplementation(() => {})

    await sessionService.logOut(session)

    expect(JSON.parse(String(failed.mock.calls[0]?.[0]))).toMatchObject({ message: "profile_stream_close_failed", user_id: session.userId })
    failed.mockRestore()
    expect(await sessionService.authenticate(session.token)).toEqual({ ok: false, code: "unauthenticated" })
  })
})

describe("SessionService notifications", () => {
  const twoSessions = async (labels: { first?: string | null; second?: string | null } = {}) => {
    const context = setup()
    const first = await context.sessionService.verify(
      await (async () => {
        const signedUp = await context.userService.signUp({ ...credentials, source })
        if (!signedUp.ok) throw new Error("unexpected")
        return { verificationToken: signedUp.verificationToken, code: codeFrom(context.sentTo(signedUp.email).at(-1)) }
      })(),
      labels.first ?? null,
    )
    if (!first.ok) throw new Error("unexpected")
    const second = await context.sessionService.logIn(credentials, labels.second ?? null)
    if (!second.ok || second.status !== "signed_in") throw new Error("unexpected")
    const session = await context.sessionService.authenticate(first.token)
    const other = await context.sessionService.authenticate(second.token)
    if (!session.ok || !other.ok) throw new Error("unexpected")
    return { ...context, session: session.session, other: other.session }
  }

  test("log in notifies one new sign-in for the new session with its Device label and time", async () => {
    const context = setup()
    await context.signUpAndVerify()
    context.signedInNotices.length = 0
    context.advance(DAY)

    const result = await context.sessionService.logIn(credentials, "Chrome on macOS")

    if (!result.ok || result.status !== "signed_in") throw new Error("unexpected")
    const opened = await context.sessionService.authenticate(result.token)
    if (!opened.ok) throw new Error("unexpected")
    expect(context.signedInNotices).toEqual([
      {
        userId: opened.session.userId,
        email: "ada@example.com",
        sessionId: opened.session.sessionId,
        deviceLabel: "Chrome on macOS",
        at: context.now(),
      },
    ])
  })

  test("sign-up verification opens a session without any notification", async () => {
    const context = setup()

    await context.signUpAndVerify()

    expect(context.signedInNotices).toHaveLength(0)
    expect(context.loggedOutNotices).toHaveLength(0)
  })

  test("a wrong password notifies nothing", async () => {
    const context = setup()
    await context.signUpAndVerify()

    await context.sessionService.logIn({ ...credentials, password: "wrong" })

    expect(context.signedInNotices).toHaveLength(0)
  })

  test("authenticate carries the Device label of the session", async () => {
    const { session, other } = await twoSessions({ first: "Chrome on macOS", second: "Firefox on Linux" })

    expect(session.deviceLabel).toBe("Chrome on macOS")
    expect(other.deviceLabel).toBe("Firefox on Linux")
  })

  test("revoking another Device notifies once, naming the logged-out Device and the acting Device", async () => {
    const context = await twoSessions({ first: "Chrome on macOS", second: "Firefox on Linux" })
    context.advance(1000)

    await context.sessionService.revoke(context.session, context.other.sessionId)

    expect(context.loggedOutNotices).toEqual([
      {
        userId: context.session.userId,
        email: "ada@example.com",
        actorSessionId: context.session.sessionId,
        actorDeviceLabel: "Chrome on macOS",
        devices: [{ sessionId: context.other.sessionId, deviceLabel: "Firefox on Linux" }],
        at: context.now(),
      },
    ])
  })

  test("revoking one's own Device through revoke notifies nothing", async () => {
    const context = await twoSessions()

    await context.sessionService.revoke(context.session, context.session.sessionId)

    expect(context.loggedOutNotices).toHaveLength(0)
  })

  test("revoking an unknown session notifies nothing", async () => {
    const context = await twoSessions()

    await context.sessionService.revoke(context.session, "unknown")

    expect(context.loggedOutNotices).toHaveLength(0)
  })

  test("revoking all other Devices notifies once with every logged-out Device", async () => {
    const context = await twoSessions({ first: "Chrome on macOS", second: "Firefox on Linux" })
    const third = await context.sessionService.logIn(credentials, null)
    if (!third.ok || third.status !== "signed_in") throw new Error("unexpected")
    const thirdSession = await context.sessionService.authenticate(third.token)
    if (!thirdSession.ok) throw new Error("unexpected")

    await context.sessionService.revokeOthers(context.session)

    expect(context.loggedOutNotices).toHaveLength(1)
    const [notice] = context.loggedOutNotices
    expect(notice?.actorSessionId).toBe(context.session.sessionId)
    expect(notice?.actorDeviceLabel).toBe("Chrome on macOS")
    expect([...(notice?.devices ?? [])].sort((a, b) => a.sessionId.localeCompare(b.sessionId))).toEqual(
      [
        { sessionId: context.other.sessionId, deviceLabel: "Firefox on Linux" },
        { sessionId: thirdSession.session.sessionId, deviceLabel: null },
      ].sort((a, b) => a.sessionId.localeCompare(b.sessionId)),
    )
  })

  test("revoking all other Devices with none left notifies nothing", async () => {
    const context = setup()
    const first = await context.signUpAndVerify()
    const session = await context.sessionService.authenticate(first.token)
    if (!session.ok) throw new Error("unexpected")

    await context.sessionService.revokeOthers(session.session)

    expect(context.loggedOutNotices).toHaveLength(0)
  })

  test("logging out one's own Device notifies nothing", async () => {
    const context = await twoSessions()

    await context.sessionService.logOut(context.session)

    expect(context.loggedOutNotices).toHaveLength(0)
  })
})

describe("SessionService.logIn for a User with passkeys", () => {
  test("answers a second-factor token and opens no session and tells no new sign-in", async () => {
    const { signUpWithPasskey, sessionService, signedInNotices, sessionRepository } = setup()
    const { userId } = await signUpWithPasskey()
    const noticesBefore = signedInNotices.length

    const result = await sessionService.logIn(credentials, "Safari on iOS")

    if (!result.ok || result.status !== "second_factor_required") throw new Error("unexpected")
    expect(result.secondFactorToken.length).toBeGreaterThanOrEqual(32)
    expect(result.email).toBe("ada@example.com")
    // Only the sign-up session exists: this log in added none.
    expect(await sessionRepository.listActive(userId, new Date(0))).toHaveLength(1)
    expect(signedInNotices).toHaveLength(noticesBefore)
  })

  test("a wrong password gets the same answer as for a User without passkeys", async () => {
    const withPasskey = setup()
    await withPasskey.signUpWithPasskey()
    const without = setup()
    await without.signUpAndVerify()
    const wrong = { email: "ada@example.com", password: "wrong horse" }

    expect(await withPasskey.sessionService.logIn(wrong)).toEqual(await without.sessionService.logIn(wrong))
  })

  test("an unverified User with passkeys is sent to the email verification first", async () => {
    const { userService, userRepository, passkeyRepository, sessionService, now } = setup()
    await userService.signUp({ ...credentials, source })
    const user = await userRepository.findByEmail(credentials.email)
    if (user === undefined) throw new Error("unexpected")
    await passkeyRepository.create({ userId: user.id, credentialId: "c", publicKey: "k", counter: 0, transports: [], name: "Key", now: now() })

    const result = await sessionService.logIn(credentials)

    expect(result).toMatchObject({ ok: true, status: "verification_required" })
  })

  test("a User without passkeys still gets a session", async () => {
    const { signUpAndVerify, sessionService } = setup()
    await signUpAndVerify()

    expect(await sessionService.logIn(credentials)).toMatchObject({ ok: true, status: "signed_in" })
  })

  test("the step is issued for the password that was checked: a password change in between answers unauthenticated", async () => {
    const context = setup()
    const { userId } = await context.signUpWithPasskey()
    const racing = createSessionService({
      passkeys: context.passkeyRepository,
      secondFactorSteps: context.secondFactorRepository,
      users: {
        ...context.userRepository,
        findByEmail: async (email) => {
          const user = await context.userRepository.findByEmail(email)
          if (user !== undefined) await context.userRepository.updatePassword({ id: userId, currentHash: user.passwordHash, newHash: "replaced" })
          return user
        },
      },
      sessions: context.sessionRepository,
      verification: context.verification,
      now: context.now,
    })

    expect(await racing.logIn(credentials)).toEqual({ ok: false, code: "unauthenticated" })
  })

  test("logs the second-factor step by User id, with no token", async () => {
    const { signUpWithPasskey, sessionService } = setup()
    const { userId } = await signUpWithPasskey()

    const result = await sessionService.logIn(credentials)

    if (!result.ok || result.status !== "second_factor_required") throw new Error("unexpected")
    const lines = loggedLines().filter((line) => line.includes("auth_second_factor_required"))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(userId)
    expect(loggedLines().filter((line) => line.includes(result.secondFactorToken))).toEqual([])
  })
})
