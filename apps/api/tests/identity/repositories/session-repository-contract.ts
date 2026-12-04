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
      await sessionRepository.create({ userId: user.id, tokenHash, now: lastUsedAt })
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
      await repositories.sessionRepository.create({ userId: user.id, tokenHash: secondHash, now })
      const first = await repositories.sessionRepository.findByTokenHash(firstHash)

      await repositories.sessionRepository.delete(first?.sessionId ?? "")

      expect(await repositories.sessionRepository.findByTokenHash(firstHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(secondHash)).toBeDefined()
    })

    test("deleteAllForUser removes every session of the user and leaves other users alone", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user, tokenHash: firstHash } = await createUserWithSession(repositories, now)
      const secondHash = uniqueTokenHash()
      await repositories.sessionRepository.create({ userId: user.id, tokenHash: secondHash, now })
      const { tokenHash: strangerHash } = await createUserWithSession(repositories, now)

      await repositories.sessionRepository.deleteAllForUser(user.id)

      expect(await repositories.sessionRepository.findByTokenHash(firstHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(secondHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(strangerHash)).toBeDefined()
    })

    test("deleteOthers removes every session of the user except the kept one and leaves other users alone", async () => {
      const repositories = createRepositories()
      const now = new Date("2026-01-01T10:00:00.000Z")
      const { user, tokenHash: keptHash } = await createUserWithSession(repositories, now)
      const otherHash = uniqueTokenHash()
      const anotherHash = uniqueTokenHash()
      await repositories.sessionRepository.create({ userId: user.id, tokenHash: otherHash, now })
      await repositories.sessionRepository.create({ userId: user.id, tokenHash: anotherHash, now })
      const { tokenHash: strangerHash } = await createUserWithSession(repositories, now)
      const kept = await repositories.sessionRepository.findByTokenHash(keptHash)

      await repositories.sessionRepository.deleteOthers(user.id, kept?.sessionId ?? "")

      expect(await repositories.sessionRepository.findByTokenHash(keptHash)).toBeDefined()
      expect(await repositories.sessionRepository.findByTokenHash(otherHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(anotherHash)).toBeUndefined()
      expect(await repositories.sessionRepository.findByTokenHash(strangerHash)).toBeDefined()
    })
  })
}
