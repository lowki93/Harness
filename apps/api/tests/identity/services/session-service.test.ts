import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createSessionService } from "../../../src/identity/services/session-service"
import { createHash } from "node:crypto"
import { credentials, DAY, setup, source, start } from "./support"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const loggedLines = () => logged.mock.calls.map((call) => String(call[0]))

describe("SessionService.logIn", () => {
  test("opens a second session for the right password", async () => {
    const { userService, sessionService } = setup()
    await userService.signUp({ ...credentials, source })

    const result = await sessionService.logIn(credentials)

    if (!result.ok) throw new Error("unexpected")
    expect(result.email).toBe("ada@example.com")
    expect(await sessionService.authenticate(result.token)).toMatchObject({ ok: true, session: { email: "ada@example.com" } })
  })

  test("returns unauthenticated for a wrong password and for an unknown email", async () => {
    const { userService, sessionService } = setup()
    await userService.signUp({ ...credentials, source })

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
    const { userService, sessionService } = setup()
    await userService.signUp({ ...credentials, source })
    for (let attempt = 0; attempt < 5; attempt++) {
      await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    }

    const result = await sessionService.logIn(credentials)

    expect(result).toEqual({ ok: false, code: "too_many_attempts" })
  })

  test("counts failures per normalised email", async () => {
    const { userService, sessionService } = setup()
    await userService.signUp({ ...credentials, source })
    for (const email of ["ADA@example.com", " ada@example.com ", "Ada@Example.com", "ada@example.com", "ada@EXAMPLE.com"]) {
      await sessionService.logIn({ email, password: "wrong horse" })
    }

    expect(await sessionService.logIn(credentials)).toEqual({ ok: false, code: "too_many_attempts" })
  })

  test("does not count a log in that throws as a failure", async () => {
    const { userRepository, sessionRepository } = setup()
    let failing = false
    const sessionService = createSessionService({
      users: {
        ...userRepository,
        findByEmail: (email) => (failing ? Promise.reject(new Error("repository down")) : userRepository.findByEmail(email)),
      },
      sessions: sessionRepository,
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

describe("SessionService.authenticate", () => {
  test("returns unauthenticated for a missing or unknown token", async () => {
    const { sessionService } = setup()

    expect(await sessionService.authenticate(undefined)).toEqual({ ok: false, code: "unauthenticated" })
    expect(await sessionService.authenticate("nope")).toEqual({ ok: false, code: "unauthenticated" })
  })

  test("writes last_used_at at most once a day and reports the renewal", async () => {
    const { userService, sessionService, sessionRepository, advance } = setup()
    const signedUp = await userService.signUp({ ...credentials, source })
    if (!signedUp.ok) throw new Error("unexpected")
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
    const { userService, sessionService, advance } = setup()
    const signedUp = await userService.signUp({ ...credentials, source })
    if (!signedUp.ok) throw new Error("unexpected")

    for (let step = 0; step < 4; step += 1) {
      advance(25 * DAY)
      expect(await sessionService.authenticate(signedUp.token)).toMatchObject({ ok: true, session: { email: "ada@example.com" } })
    }
  })

  test("returns session_expired after more than 30 days without use", async () => {
    const { userService, sessionService, advance } = setup()
    const signedUp = await userService.signUp({ ...credentials, source })
    if (!signedUp.ok) throw new Error("unexpected")

    advance(30 * DAY + 1)

    expect(await sessionService.authenticate(signedUp.token)).toEqual({ ok: false, code: "session_expired" })
  })
})

describe("SessionService.logOut", () => {
  test("deletes only the named session", async () => {
    const { userService, sessionService } = setup()
    const first = await userService.signUp({ ...credentials, source })
    const second = await sessionService.logIn(credentials)
    if (!first.ok || !second.ok) throw new Error("unexpected")
    const session = await sessionService.authenticate(first.token)
    if (!session.ok) throw new Error("unexpected")

    await sessionService.logOut(session.session)

    expect(await sessionService.authenticate(first.token)).toEqual({ ok: false, code: "unauthenticated" })
    expect(await sessionService.authenticate(second.token)).toMatchObject({ ok: true, session: { email: "ada@example.com" } })
  })
})

describe("auth events logging", () => {
  test("logs one line per event with the user id and never the email, password or token", async () => {
    const { userService, sessionService } = setup()

    const signedUp = await userService.signUp({ ...credentials, source })
    await sessionService.logIn({ email: "ada@example.com", password: "wrong horse" })
    await sessionService.logIn({ email: "nobody@example.com", password: "wrong horse" })
    const loggedIn = await sessionService.logIn(credentials)
    if (!signedUp.ok || !loggedIn.ok) throw new Error("unexpected")
    const session = await sessionService.authenticate(loggedIn.token)
    if (!session.ok) throw new Error("unexpected")
    await sessionService.logOut(session.session)

    const entries = loggedLines().map((line) => JSON.parse(line) as Record<string, string>)
    expect(entries.map((entry) => entry["message"])).toEqual([
      "auth_sign_up",
      "auth_log_in_failed",
      "auth_log_in_failed",
      "auth_log_in_succeeded",
      "auth_log_out",
    ])
    expect(entries[0]?.["user_id"]).toBe(session.session.userId)
    expect(entries[2]?.["user_id"]).toBeUndefined()
    const everything = loggedLines().join("\n")
    for (const secret of ["ada@example.com", "nobody@example.com", "correct horse", "wrong horse", signedUp.token, loggedIn.token]) {
      expect(everything).not.toContain(secret)
    }
  })
})
