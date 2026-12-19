import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { PasskeyRepository } from "../../../src/identity/repositories/passkey-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface PasskeyHarness {
  readonly users: UserRepository
  readonly passkeys: PasskeyRepository
}

const now = new Date("2026-01-01T00:00:00Z")

// Every test builds its own users and credential ids, so a shared database needs no cleanup.
const newUser = async ({ users }: PasskeyHarness) => {
  const created = await users.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now })
  if (created === "email_taken") throw new Error("unique email collided")
  return created.id
}

const input = (userId: string, overrides: { credentialId?: string; name?: string; now?: Date } = {}) => ({
  userId,
  credentialId: overrides.credentialId ?? randomUUID(),
  publicKey: "cHVibGljLWtleQ",
  counter: 0,
  transports: ["internal", "hybrid"],
  name: overrides.name ?? "Chrome on macOS",
  now: overrides.now ?? now,
})

export const describePasskeyRepositoryContract = (name: string, createHarness: () => PasskeyHarness) => {
  describe(`${name} PasskeyRepository`, () => {
    test("create stores a passkey with no last use, and list returns it", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const credentialId = randomUUID()

      const created = await harness.passkeys.create(input(userId, { credentialId }))

      if (created === "credential_taken") throw new Error("unexpected duplicate")
      expect(created).toMatchObject({
        userId,
        credentialId,
        publicKey: "cHVibGljLWtleQ",
        counter: 0,
        transports: ["internal", "hybrid"],
        name: "Chrome on macOS",
        createdAt: now,
        lastUsedAt: null,
      })
      expect(await harness.passkeys.listByUserId(userId)).toEqual([created])
    })

    test("list returns only the User's passkeys, oldest first, and nothing for a User with none", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const otherId = await newUser(harness)
      const later = await harness.passkeys.create(input(userId, { name: "Later", now: new Date("2026-01-02T00:00:00Z") }))
      const earlier = await harness.passkeys.create(input(userId, { name: "Earlier", now }))
      await harness.passkeys.create(input(otherId, { name: "Not mine" }))

      const listed = await harness.passkeys.listByUserId(userId)

      expect(listed.map((passkey) => passkey.name)).toEqual(["Earlier", "Later"])
      expect(listed).toEqual([earlier as never, later as never])
      expect(await harness.passkeys.listByUserId(randomUUID())).toEqual([])
    })

    test("create refuses a credential id that is already registered, even for another User", async () => {
      const harness = createHarness()
      const credentialId = randomUUID()
      await harness.passkeys.create(input(await newUser(harness), { credentialId }))

      const duplicate = await harness.passkeys.create(input(await newUser(harness), { credentialId }))

      expect(duplicate).toBe("credential_taken")
    })

    test("deleteForUser removes the passkey and answers it", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const created = await harness.passkeys.create(input(userId))
      if (created === "credential_taken") throw new Error("unexpected duplicate")

      const removed = await harness.passkeys.deleteForUser(userId, created.id)

      expect(removed).toEqual(created)
      expect(await harness.passkeys.listByUserId(userId)).toEqual([])
    })

    test("deleteForUser changes nothing for an unknown id or another User's passkey", async () => {
      const harness = createHarness()
      const ownerId = await newUser(harness)
      const created = await harness.passkeys.create(input(ownerId))
      if (created === "credential_taken") throw new Error("unexpected duplicate")

      expect(await harness.passkeys.deleteForUser(ownerId, randomUUID())).toBeUndefined()
      expect(await harness.passkeys.deleteForUser(await newUser(harness), created.id)).toBeUndefined()
      expect(await harness.passkeys.listByUserId(ownerId)).toEqual([created])
    })

    test("recordUse stores the new counter and the moment of use", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const created = await harness.passkeys.create(input(userId))
      if (created === "credential_taken") throw new Error("unexpected duplicate")
      const usedAt = new Date("2026-01-03T00:00:00Z")

      await harness.passkeys.recordUse({ passkeyId: created.id, counter: 7, now: usedAt })

      expect(await harness.passkeys.listByUserId(userId)).toEqual([{ ...created, counter: 7, lastUsedAt: usedAt }])
    })

    test("recordUse on an unknown passkey changes nothing", async () => {
      const harness = createHarness()

      await harness.passkeys.recordUse({ passkeyId: randomUUID(), counter: 1, now })
    })

    test("deleting the User deletes their passkeys", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      await harness.passkeys.create(input(userId))

      await harness.users.deleteById(userId)

      expect(await harness.passkeys.listByUserId(userId)).toEqual([])
    })
  })
}
