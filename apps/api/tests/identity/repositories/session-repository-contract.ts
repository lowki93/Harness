import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

// Every test builds its own unique email and token hash, so a shared database needs no cleanup.
const uniqueEmail = () => `${randomUUID()}@example.com`
const uniqueTokenHash = () => randomUUID()

export interface RepositoryPair {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
}

export const describeSessionRepositoryContract = (name: string, createRepositories: () => RepositoryPair) => {
  describe(`${name} SessionRepository`, () => {
    const createUserWithSession = async ({ userRepository, sessionRepository }: RepositoryPair, lastUsedAt: Date) => {
      const email = uniqueEmail()
      const user = await userRepository.create({ email, passwordHash: "hash", now: lastUsedAt })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      const tokenHash = uniqueTokenHash()
      await sessionRepository.create({ userId: user.id, tokenHash, now: lastUsedAt, expectedPasswordHash: "hash", deviceLabel: null })
      return { user, email, tokenHash }
    }

    test("finds a session by token hash with the user email and last use", async () => {
      const repositories = createRepositories()
      const lastUsedAt = new Date("2026-01-01T10:00:00.000Z")
      const { user, email, tokenHash } = await createUserWithSession(repositories, lastUsedAt)

      const session = await repositories.sessionRepository.findByTokenHash(tokenHash)

      expect(session).toMatchObject({ userId: user.id, email, lastUsedAt })
      expect(session?.sessionId).toBeString()
    })

    test("returns undefined for an unknown token hash", async () => {
      const { sessionRepository } = createRepositories()

      expect(await sessionRepository.findByTokenHash(uniqueTokenHash())).toBeUndefined()
    })

    test("touch updates the last use", async () => {
      const repositories = createRepositories()
      const { tokenHash } = await createUserWithSession(repositories, new Date("2026-01-01T10:00:00.000Z"))
      const session = await repositories.sessionRepository.findByTokenHash(tokenHash)
      const later = new Date("2026-01-03T10:00:00.000Z")

      await repositories.sessionRepository.touch(session?.sessionId ?? "", later)

      expect((await repositories.sessionRepository.findByTokenHash(tokenHash))?.lastUsedAt).toEqual(later)
    })

    test("two sessions of one user coexist and delete removes only the named one", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user, tokenHash: firstHash } = await createUserWithSession(repositories, now)
      const secondHash = uniqueTokenHash()
      await repositories.sessionRepository.create({
        userId: user.id,
        tokenHash: secondHash,
        now,
        expectedPasswordHash: "hash", deviceLabel: null,
      })
      const first = await repositories.sessionRepository.findByTokenHash(firstHash)

      await repositories.sessionRepository.delete(first?.sessionId ?? "")

      expect(await repositories.sessionRepository.findByTokenHash(firstHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(secondHash)).toBeDefined()
    })

    test("create inserts the session while the user still has the expected password hash", async () => {
      const { userRepository, sessionRepository } = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const user = await userRepository.create({ email: uniqueEmail(), passwordHash: "hash", now })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      const tokenHash = uniqueTokenHash()

      const created = await sessionRepository.create({ userId: user.id, tokenHash, now, expectedPasswordHash: "hash", deviceLabel: "Chrome on macOS" })

      const stored = await sessionRepository.findByTokenHash(tokenHash)
      expect(created).toBe(stored?.sessionId)
      expect(stored).toMatchObject({ deviceLabel: "Chrome on macOS" })
    })

    test("create inserts nothing when the password hash changed since it was checked", async () => {
      const { userRepository, sessionRepository } = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const user = await userRepository.create({ email: uniqueEmail(), passwordHash: "hash", now })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      await userRepository.updatePassword({ id: user.id, currentHash: "hash", newHash: "replaced" })
      const tokenHash = uniqueTokenHash()

      const created = await sessionRepository.create({ userId: user.id, tokenHash, now, expectedPasswordHash: "hash", deviceLabel: null })

      expect(created).toBeUndefined()
      expect(await sessionRepository.findByTokenHash(tokenHash)).toBeUndefined()
    })

    test("deleteOthers answers the id and label of every session it removed", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user, tokenHash: keptHash } = await createUserWithSession(repositories, now)
      const labelledHash = uniqueTokenHash()
      await repositories.sessionRepository.create({ userId: user.id, tokenHash: labelledHash, now, expectedPasswordHash: "hash", deviceLabel: "Firefox on Linux" })
      const kept = await repositories.sessionRepository.findByTokenHash(keptHash)
      const labelled = await repositories.sessionRepository.findByTokenHash(labelledHash)

      const removed = await repositories.sessionRepository.deleteOthers(user.id, kept?.sessionId ?? "")

      expect(removed).toEqual([{ sessionId: labelled?.sessionId ?? "", deviceLabel: "Firefox on Linux" }])
    })

    test("deleteOthers removes every session of the user except the kept one and leaves other users alone", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user, tokenHash: keptHash } = await createUserWithSession(repositories, now)
      const otherHash = uniqueTokenHash()
      const anotherHash = uniqueTokenHash()
      await repositories.sessionRepository.create({
        userId: user.id,
        tokenHash: otherHash,
        now,
        expectedPasswordHash: "hash", deviceLabel: null,
      })
      await repositories.sessionRepository.create({
        userId: user.id,
        tokenHash: anotherHash,
        now,
        expectedPasswordHash: "hash", deviceLabel: null,
      })
      const { tokenHash: strangerHash } = await createUserWithSession(repositories, now)
      const kept = await repositories.sessionRepository.findByTokenHash(keptHash)

      const removed = await repositories.sessionRepository.deleteOthers(user.id, kept?.sessionId ?? "")

      expect(removed).toHaveLength(2)
      expect(await repositories.sessionRepository.findByTokenHash(keptHash)).toBeDefined()
      expect(await repositories.sessionRepository.findByTokenHash(otherHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(anotherHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(strangerHash)).toBeDefined()
    })

    test("deleteForUser removes the user's own session and answers its id and label", async () => {
      const repositories = createRepositories()
      const { user, tokenHash } = await createUserWithSession(repositories, new Date("2026-01-01T10:00:00.000Z"))
      const session = await repositories.sessionRepository.findByTokenHash(tokenHash)

      const first = await repositories.sessionRepository.deleteForUser(user.id, session?.sessionId ?? "")
      const second = await repositories.sessionRepository.deleteForUser(user.id, session?.sessionId ?? "")

      expect(first).toEqual({ sessionId: session?.sessionId ?? "", deviceLabel: null })
      expect(second).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(tokenHash)).toBeUndefined()
    })

    test("deleteForUser leaves another user's session untouched and answers nothing", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user } = await createUserWithSession(repositories, now)
      const { tokenHash: strangerHash } = await createUserWithSession(repositories, now)
      const stranger = await repositories.sessionRepository.findByTokenHash(strangerHash)

      const removed = await repositories.sessionRepository.deleteForUser(user.id, stranger?.sessionId ?? "")

      expect(removed).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(strangerHash)).toBeDefined()
    })

    test("listActive returns the user's sessions used since the cutoff with their label and dates", async () => {
      const repositories = createRepositories()
      const signedIn = new Date("2026-01-01T10:00:00.000Z")
      const { user, tokenHash } = await createUserWithSession(repositories, signedIn)
      const staleHash = uniqueTokenHash()
      await repositories.sessionRepository.create({
        userId: user.id,
        tokenHash: staleHash,
        now: new Date("2025-11-01T10:00:00.000Z"),
        expectedPasswordHash: "hash",
        deviceLabel: "Firefox on Linux",
      })
      const labelledHash = uniqueTokenHash()
      await repositories.sessionRepository.create({
        userId: user.id,
        tokenHash: labelledHash,
        now: signedIn,
        expectedPasswordHash: "hash",
        deviceLabel: "Chrome on macOS",
      })
      const touched = await repositories.sessionRepository.findByTokenHash(labelledHash)
      const later = new Date("2026-01-05T10:00:00.000Z")
      await repositories.sessionRepository.touch(touched?.sessionId ?? "", later)

      const listed = await repositories.sessionRepository.listActive(user.id, new Date("2025-12-31T10:00:00.000Z"))

      expect(listed).toHaveLength(2)
      expect(listed.find((session) => session.sessionId === touched?.sessionId)).toEqual({
        sessionId: touched?.sessionId ?? "",
        deviceLabel: "Chrome on macOS",
        createdAt: signedIn,
        lastUsedAt: later,
      })
      const unlabelled = await repositories.sessionRepository.findByTokenHash(tokenHash)
      expect(listed.find((session) => session.sessionId === unlabelled?.sessionId)?.deviceLabel).toBeNull()
    })

    test("listActive leaves out other users' sessions", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user } = await createUserWithSession(repositories, now)
      await createUserWithSession(repositories, now)

      const listed = await repositories.sessionRepository.listActive(user.id, new Date("2025-12-01T10:00:00.000Z"))

      expect(listed).toHaveLength(1)
    })
  })
}
