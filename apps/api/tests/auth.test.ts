import { createHash } from "node:crypto"

import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createAuth } from "../src/auth"
import { createInMemoryAccountStore } from "./fakes/in-memory-account-store"

const DAY = 24 * 60 * 60 * 1000
const start = new Date("2026-01-01T00:00:00Z")

const setup = () => {
  let current = start
  const store = createInMemoryAccountStore()
  const auth = createAuth({ store, now: () => current })
  return {
    store,
    auth,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const loggedLines = () => logged.mock.calls.map((call) => String(call[0]))

describe("signUp", () => {
  test("stores an argon2id hash and only the SHA-256 hash of the token", async () => {
    const { auth, store } = setup()

    const result = await auth.signUp({ email: "ada@example.com", password: "correct horse" })

    if (result === "email_taken") throw new Error("unexpected")
    const account = await store.findAccountByEmail("ada@example.com")
    expect(account?.passwordHash).toStartWith("$argon2id$")
    const tokenHash = createHash("sha256").update(result.token).digest("hex")
    expect((await store.findSessionByTokenHash(tokenHash))?.email).toBe("ada@example.com")
    expect(await store.findSessionByTokenHash(result.token)).toBeUndefined()
  })

  test("returns email_taken for an existing email", async () => {
    const { auth } = setup()
    await auth.signUp({ email: "ada@example.com", password: "correct horse" })

    expect(await auth.signUp({ email: "ada@example.com", password: "another one1" })).toBe("email_taken")
  })

  test("issues distinct 43-character base64url tokens", async () => {
    const { auth } = setup()

    const first = await auth.signUp({ email: "a@example.com", password: "correct horse" })
    const second = await auth.signUp({ email: "b@example.com", password: "correct horse" })

    if (first === "email_taken" || second === "email_taken") throw new Error("unexpected")
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(first.token).not.toBe(second.token)
  })
})

describe("logIn", () => {
  test("opens a second session for the right password", async () => {
    const { auth } = setup()
    await auth.signUp({ email: "ada@example.com", password: "correct horse" })

    const result = await auth.logIn({ email: "ada@example.com", password: "correct horse" })

    if (result === "invalid_credentials") throw new Error("unexpected")
    expect(result.email).toBe("ada@example.com")
    expect(await auth.authenticate(result.token)).toMatchObject({ email: "ada@example.com" })
  })

  test("returns invalid_credentials for a wrong password and for an unknown email", async () => {
    const { auth } = setup()
    await auth.signUp({ email: "ada@example.com", password: "correct horse" })

    expect(await auth.logIn({ email: "ada@example.com", password: "wrong horse" })).toBe("invalid_credentials")
    expect(await auth.logIn({ email: "nobody@example.com", password: "correct horse" })).toBe(
      "invalid_credentials",
    )
  })
})

describe("authenticate", () => {
  test("returns unauthenticated for a missing or unknown token", async () => {
    const { auth } = setup()

    expect(await auth.authenticate(undefined)).toBe("unauthenticated")
    expect(await auth.authenticate("nope")).toBe("unauthenticated")
  })

  test("writes last_used_at at most once a day and reports the renewal", async () => {
    const { auth, store, advance } = setup()
    const signedUp = await auth.signUp({ email: "ada@example.com", password: "correct horse" })
    if (signedUp === "email_taken") throw new Error("unexpected")
    const tokenHash = createHash("sha256").update(signedUp.token).digest("hex")

    advance(DAY / 2)
    const sameDay = await auth.authenticate(signedUp.token)
    advance(DAY / 2)
    const nextDay = await auth.authenticate(signedUp.token)

    expect(sameDay).toMatchObject({ renewed: false })
    expect(nextDay).toMatchObject({ renewed: true })
    expect((await store.findSessionByTokenHash(tokenHash))?.lastUsedAt).toEqual(
      new Date(start.getTime() + DAY),
    )
  })

  test("keeps a session alive while it is used within 30 days", async () => {
    const { auth, advance } = setup()
    const signedUp = await auth.signUp({ email: "ada@example.com", password: "correct horse" })
    if (signedUp === "email_taken") throw new Error("unexpected")

    for (let step = 0; step < 4; step += 1) {
      advance(25 * DAY)
      expect(await auth.authenticate(signedUp.token)).toMatchObject({ email: "ada@example.com" })
    }
  })

  test("returns session_expired after more than 30 days without use", async () => {
    const { auth, advance } = setup()
    const signedUp = await auth.signUp({ email: "ada@example.com", password: "correct horse" })
    if (signedUp === "email_taken") throw new Error("unexpected")

    advance(30 * DAY + 1)

    expect(await auth.authenticate(signedUp.token)).toBe("session_expired")
  })
})

describe("logOut", () => {
  test("deletes only the named session", async () => {
    const { auth } = setup()
    const first = await auth.signUp({ email: "ada@example.com", password: "correct horse" })
    const second = await auth.logIn({ email: "ada@example.com", password: "correct horse" })
    if (first === "email_taken" || second === "invalid_credentials") throw new Error("unexpected")
    const session = await auth.authenticate(first.token)
    if (typeof session === "string") throw new Error("unexpected")

    await auth.logOut(session)

    expect(await auth.authenticate(first.token)).toBe("unauthenticated")
    expect(await auth.authenticate(second.token)).toMatchObject({ email: "ada@example.com" })
  })
})

describe("auth events logging", () => {
  test("logs one line per event with the account id and never the email, password or token", async () => {
    const { auth } = setup()

    const signedUp = await auth.signUp({ email: "ada@example.com", password: "correct horse" })
    await auth.logIn({ email: "ada@example.com", password: "wrong horse" })
    await auth.logIn({ email: "nobody@example.com", password: "wrong horse" })
    const loggedIn = await auth.logIn({ email: "ada@example.com", password: "correct horse" })
    if (signedUp === "email_taken" || loggedIn === "invalid_credentials") throw new Error("unexpected")
    const session = await auth.authenticate(loggedIn.token)
    if (typeof session === "string") throw new Error("unexpected")
    await auth.logOut(session)

    const entries = loggedLines().map((line) => JSON.parse(line) as Record<string, string>)
    expect(entries.map((entry) => entry["message"])).toEqual([
      "auth_sign_up",
      "auth_log_in_failed",
      "auth_log_in_failed",
      "auth_log_in_succeeded",
      "auth_log_out",
    ])
    expect(entries[0]?.["account_id"]).toBe(session.accountId)
    expect(entries[2]?.["account_id"]).toBeUndefined()
    const everything = loggedLines().join("\n")
    for (const secret of ["ada@example.com", "nobody@example.com", "correct horse", "wrong horse", signedUp.token, loggedIn.token]) {
      expect(everything).not.toContain(secret)
    }
  })
})
