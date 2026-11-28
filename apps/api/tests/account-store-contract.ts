import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { AccountStore } from "../src/account-store"

// Every test builds its own unique email and token hash, so a shared database needs no cleanup.
const uniqueEmail = () => `${randomUUID()}@example.com`
const uniqueTokenHash = () => randomUUID()

export const describeAccountStoreContract = (name: string, createStore: () => AccountStore) => {
  describe(`${name} AccountStore`, () => {
    describe("createAccount", () => {
      test("returns the new account with the email as given", async () => {
        const store = createStore()
        const email = uniqueEmail()

        const result = await store.createAccount({ email, passwordHash: "hash", now: new Date() })

        expect(result).not.toBe("email_taken")
        expect(result).toMatchObject({ email })
      })

      test("returns email_taken for an email already registered", async () => {
        const store = createStore()
        const email = uniqueEmail()
        await store.createAccount({ email, passwordHash: "hash", now: new Date() })

        const result = await store.createAccount({ email, passwordHash: "other", now: new Date() })

        expect(result).toBe("email_taken")
      })
    })

    describe("findAccountByEmail", () => {
      test("returns the account with its password hash", async () => {
        const store = createStore()
        const email = uniqueEmail()
        const created = await store.createAccount({ email, passwordHash: "secret-hash", now: new Date() })

        const found = await store.findAccountByEmail(email)

        expect(found).toEqual({
          id: created === "email_taken" ? "" : created.id,
          email,
          passwordHash: "secret-hash",
        })
      })

      test("returns undefined for an unknown email", async () => {
        const store = createStore()

        expect(await store.findAccountByEmail(uniqueEmail())).toBeUndefined()
      })
    })

    describe("sessions", () => {
      const createAccountWithSession = async (store: AccountStore, lastUsedAt: Date) => {
        const email = uniqueEmail()
        const account = await store.createAccount({ email, passwordHash: "hash", now: lastUsedAt })
        if (account === "email_taken") throw new Error("unexpected email_taken")
        const tokenHash = uniqueTokenHash()
        await store.createSession({ accountId: account.id, tokenHash, now: lastUsedAt })
        return { account, email, tokenHash }
      }

      test("finds a session by token hash with the account email and last use", async () => {
        const store = createStore()
        const lastUsedAt = new Date("2026-01-01T10:00:00.000Z")
        const { account, email, tokenHash } = await createAccountWithSession(store, lastUsedAt)

        const session = await store.findSessionByTokenHash(tokenHash)

        expect(session).toMatchObject({ accountId: account.id, email, lastUsedAt })
        expect(session?.sessionId).toBeString()
      })

      test("returns undefined for an unknown token hash", async () => {
        const store = createStore()

        expect(await store.findSessionByTokenHash(uniqueTokenHash())).toBeUndefined()
      })

      test("touchSession updates the last use", async () => {
        const store = createStore()
        const { tokenHash } = await createAccountWithSession(store, new Date("2026-01-01T10:00:00.000Z"))
        const session = await store.findSessionByTokenHash(tokenHash)
        const later = new Date("2026-01-03T10:00:00.000Z")

        await store.touchSession(session?.sessionId ?? "", later)

        expect((await store.findSessionByTokenHash(tokenHash))?.lastUsedAt).toEqual(later)
      })

      test("two sessions of one account coexist and deleteSession removes only the named one", async () => {
        const store = createStore()
        const now = new Date("2026-01-01T10:00:00.000Z")
        const { account, tokenHash: firstHash } = await createAccountWithSession(store, now)
        const secondHash = uniqueTokenHash()
        await store.createSession({ accountId: account.id, tokenHash: secondHash, now })
        const first = await store.findSessionByTokenHash(firstHash)

        await store.deleteSession(first?.sessionId ?? "")

        expect(await store.findSessionByTokenHash(firstHash)).toBeUndefined()
        expect(await store.findSessionByTokenHash(secondHash)).toBeDefined()
      })
    })
  })
}
