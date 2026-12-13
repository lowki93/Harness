import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { PasswordResetRepository } from "../../../src/identity/repositories/password-reset-repository"
import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"
import type { PushRegistrationRepository } from "../../../src/notifications/repositories/push-registration-repository"

export interface PushRegistrationRepositoryTrio {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly passwordResetRepository: PasswordResetRepository
  readonly pushRegistrationRepository: PushRegistrationRepository
}

const now = new Date("2026-01-01T10:00:00Z")
const DAY = 24 * 60 * 60 * 1000
// The sliding window identity applies: a session idle for longer than this is expired.
const activeSince = new Date(now.getTime() - 30 * DAY)

// Every test creates its own users, sessions and tokens, so a shared database needs no cleanup.
export const describePushRegistrationRepositoryContract = (name: string, createRepositories: () => PushRegistrationRepositoryTrio) => {
  describe(`${name} PushRegistrationRepository`, () => {
    const createUser = async ({ userRepository }: PushRegistrationRepositoryTrio) => {
      const user = await userRepository.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      return user.id
    }
    const createSession = async ({ sessionRepository }: PushRegistrationRepositoryTrio, userId: string, at: Date = now) => {
      const sessionId = await sessionRepository.create({
        userId,
        tokenHash: randomUUID(),
        now: at,
        expectedPasswordHash: "hash",
        deviceLabel: "Chrome on macOS",
      })
      if (sessionId === undefined) throw new Error("session not created")
      return sessionId
    }
    const newToken = () => `token-${randomUUID()}`
    // The user with two sessions and a token registered on each.
    const registered = async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const first = await createSession(repositories, userId)
      const second = await createSession(repositories, userId)
      const firstToken = newToken()
      const secondToken = newToken()
      await repositories.pushRegistrationRepository.upsert({ sessionId: first, userId, token: firstToken, now })
      await repositories.pushRegistrationRepository.upsert({ sessionId: second, userId, token: secondToken, now })
      return { repositories, userId, first, second, firstToken, secondToken }
    }
    const tokensOf = async (repositories: PushRegistrationRepositoryTrio, userId: string) =>
      (await repositories.pushRegistrationRepository.listOthers(userId, randomUUID(), activeSince)).map((registration) => registration.token).sort()

    test("stores the token of the session and lists it for the user's other sessions", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const sessionId = await createSession(repositories, userId)
      const actingId = await createSession(repositories, userId)
      const token = newToken()

      expect(await repositories.pushRegistrationRepository.upsert({ sessionId, userId, token, now })).toBe(true)

      expect(await repositories.pushRegistrationRepository.listOthers(userId, actingId, activeSince)).toEqual([{ sessionId, token }])
    })

    test("never lists the acting session's own registration", async () => {
      const { repositories, userId, first, second, secondToken } = await registered()

      expect(await repositories.pushRegistrationRepository.listOthers(userId, first, activeSince)).toEqual([{ sessionId: second, token: secondToken }])
    })

    test("never lists another user's registrations", async () => {
      const { repositories, userId, first } = await registered()
      const strangerId = await createUser(repositories)
      const strangerSession = await createSession(repositories, strangerId)
      await repositories.pushRegistrationRepository.upsert({ sessionId: strangerSession, userId: strangerId, token: newToken(), now })

      expect((await repositories.pushRegistrationRepository.listOthers(userId, first, activeSince)).map((entry) => entry.sessionId)).not.toContain(
        strangerSession,
      )
    })

    test("never lists a session idle for more than 30 days, and lists one at the edge of the window", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const acting = await createSession(repositories, userId)
      const expired = await createSession(repositories, userId, new Date(activeSince.getTime() - 1))
      const edge = await createSession(repositories, userId, activeSince)
      const expiredToken = newToken()
      const edgeToken = newToken()
      await repositories.pushRegistrationRepository.upsert({ sessionId: expired, userId, token: expiredToken, now })
      await repositories.pushRegistrationRepository.upsert({ sessionId: edge, userId, token: edgeToken, now })

      expect(await repositories.pushRegistrationRepository.listOthers(userId, acting, activeSince)).toEqual([
        { sessionId: edge, token: edgeToken },
      ])
    })

    test("a session used again after a long idle is listed again", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const acting = await createSession(repositories, userId)
      const idle = await createSession(repositories, userId, new Date(activeSince.getTime() - DAY))
      const token = newToken()
      await repositories.pushRegistrationRepository.upsert({ sessionId: idle, userId, token, now })

      await repositories.sessionRepository.touch(idle, now)

      expect(await repositories.pushRegistrationRepository.listOthers(userId, acting, activeSince)).toEqual([{ sessionId: idle, token }])
    })

    test("registering again replaces the session's token", async () => {
      const { repositories, userId, first, firstToken, secondToken } = await registered()
      const fresh = newToken()

      await repositories.pushRegistrationRepository.upsert({ sessionId: first, userId, token: fresh, now })

      expect(await tokensOf(repositories, userId)).toEqual([fresh, secondToken].sort())
      expect(await tokensOf(repositories, userId)).not.toContain(firstToken)
    })

    test("a token registered by another session moves to the new one", async () => {
      const { repositories, userId, first, second, firstToken, secondToken } = await registered()

      await repositories.pushRegistrationRepository.upsert({ sessionId: second, userId, token: firstToken, now })

      expect(await repositories.pushRegistrationRepository.listOthers(userId, randomUUID(), activeSince)).toEqual([{ sessionId: second, token: firstToken }])
      expect(await tokensOf(repositories, userId)).not.toContain(secondToken)
      expect((await repositories.pushRegistrationRepository.listOthers(userId, second, activeSince)).map((entry) => entry.sessionId)).not.toContain(first)
    })

    test("a token moves between users too, as when two accounts share a phone", async () => {
      const { repositories, userId, firstToken } = await registered()
      const strangerId = await createUser(repositories)
      const strangerSession = await createSession(repositories, strangerId)

      await repositories.pushRegistrationRepository.upsert({ sessionId: strangerSession, userId: strangerId, token: firstToken, now })

      expect(await tokensOf(repositories, strangerId)).toEqual([firstToken])
      expect(await tokensOf(repositories, userId)).not.toContain(firstToken)
    })

    test("refuses a session that belongs to another user, and one that does not exist, and stores nothing", async () => {
      const repositories = createRepositories()
      const userId = await createUser(repositories)
      const strangerId = await createUser(repositories)
      const strangerSession = await createSession(repositories, strangerId)
      const token = newToken()

      expect(await repositories.pushRegistrationRepository.upsert({ sessionId: strangerSession, userId, token, now })).toBe(false)
      expect(await repositories.pushRegistrationRepository.upsert({ sessionId: randomUUID(), userId, token, now })).toBe(false)

      expect(await tokensOf(repositories, userId)).toEqual([])
      expect(await tokensOf(repositories, strangerId)).toEqual([])
    })

    test("remove drops the session's registration only and is idempotent", async () => {
      const { repositories, userId, first, secondToken } = await registered()

      await repositories.pushRegistrationRepository.remove(first)
      await repositories.pushRegistrationRepository.remove(first)

      expect(await tokensOf(repositories, userId)).toEqual([secondToken])
    })

    test("removeByToken drops that token only, and an unknown token is not an error", async () => {
      const { repositories, userId, firstToken, secondToken } = await registered()

      await repositories.pushRegistrationRepository.removeByToken(firstToken)
      await repositories.pushRegistrationRepository.removeByToken(newToken())

      expect(await tokensOf(repositories, userId)).toEqual([secondToken])
    })

    test("logging out a session drops its registration", async () => {
      const { repositories, userId, first, secondToken } = await registered()

      await repositories.sessionRepository.delete(first)

      expect(await tokensOf(repositories, userId)).toEqual([secondToken])
    })

    test("revoking a session drops its registration", async () => {
      const { repositories, userId, first, secondToken } = await registered()

      await repositories.sessionRepository.deleteForUser(userId, first)

      expect(await tokensOf(repositories, userId)).toEqual([secondToken])
    })

    test("revoking the other sessions, as a password change does, drops their registrations and keeps the kept one", async () => {
      const { repositories, userId, first, firstToken } = await registered()

      await repositories.sessionRepository.deleteOthers(userId, first)

      expect(await tokensOf(repositories, userId)).toEqual([firstToken])
    })

    test("a password reset ends every session and drops every registration", async () => {
      const { repositories, userId } = await registered()
      const tokenHash = randomUUID()
      await repositories.passwordResetRepository.save({ userId, tokenHash, codeHash: "code", expiresAt: new Date("2026-01-01T11:00:00Z") })

      const consumed = await repositories.passwordResetRepository.consume({ tokenHash, codeHash: "code", newPasswordHash: "new", now })

      expect(consumed?.userId).toBe(userId)
      expect(await tokensOf(repositories, userId)).toEqual([])
    })

    test("deleting the user drops their registrations and leaves other users' alone", async () => {
      const { repositories, userId } = await registered()
      const strangerId = await createUser(repositories)
      const strangerSession = await createSession(repositories, strangerId)
      const strangerToken = newToken()
      await repositories.pushRegistrationRepository.upsert({ sessionId: strangerSession, userId: strangerId, token: strangerToken, now })

      await repositories.userRepository.deleteById(userId)

      expect(await tokensOf(repositories, userId)).toEqual([])
      expect(await tokensOf(repositories, strangerId)).toEqual([strangerToken])
    })
  })
}
