import { createHash, randomBytes } from "node:crypto"

import type { AccountStore } from "./account-store"
import { logInfo } from "./log"

const DAY_MS = 24 * 60 * 60 * 1000
export const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60
const SESSION_LIFETIME_MS = SESSION_LIFETIME_SECONDS * 1000

export interface AuthDependencies {
  readonly store: AccountStore
  readonly now: () => Date
}

export interface AuthenticatedSession {
  readonly sessionId: string
  readonly accountId: string
  readonly email: string
  readonly token: string
  // True when last_used_at was written, so the caller renews the cookie (D29).
  readonly renewed: boolean
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

export const createAuth = ({ store, now }: AuthDependencies) => {
  // Verified against when the email is unknown, so a wrong email costs about as much as a wrong password.
  let decoyHash: Promise<string> | undefined
  const getDecoyHash = () => (decoyHash ??= Bun.password.hash(randomBytes(16).toString("hex"), "argon2id"))

  const openSession = async (accountId: string) => {
    const token = randomBytes(32).toString("base64url")
    await store.createSession({ accountId, tokenHash: hashToken(token), now: now() })
    return token
  }

  return {
    signUp: async ({ email, password }: { email: string; password: string }) => {
      const passwordHash = await Bun.password.hash(password, "argon2id")
      const account = await store.createAccount({ email, passwordHash, now: now() })
      if (account === "email_taken") return "email_taken" as const
      const token = await openSession(account.id)
      logInfo("auth_sign_up", { account_id: account.id })
      return { token, email: account.email }
    },

    logIn: async ({ email, password }: { email: string; password: string }) => {
      const account = await store.findAccountByEmail(email)
      const valid = await Bun.password.verify(password, account?.passwordHash ?? (await getDecoyHash()))
      if (account === undefined || !valid) {
        logInfo("auth_log_in_failed", account === undefined ? {} : { account_id: account.id })
        return "invalid_credentials" as const
      }
      const token = await openSession(account.id)
      logInfo("auth_log_in_succeeded", { account_id: account.id })
      return { token, email: account.email }
    },

    authenticate: async (
      token: string | undefined,
    ): Promise<AuthenticatedSession | "unauthenticated" | "session_expired"> => {
      if (token === undefined || token === "") return "unauthenticated"
      const stored = await store.findSessionByTokenHash(hashToken(token))
      if (stored === undefined) return "unauthenticated"
      const current = now()
      const idle = current.getTime() - stored.lastUsedAt.getTime()
      if (idle > SESSION_LIFETIME_MS) return "session_expired"
      const renewed = idle >= DAY_MS
      if (renewed) await store.touchSession(stored.sessionId, current)
      return {
        sessionId: stored.sessionId,
        accountId: stored.accountId,
        email: stored.email,
        token,
        renewed,
      }
    },

    logOut: async (session: AuthenticatedSession) => {
      await store.deleteSession(session.sessionId)
      logInfo("auth_log_out", { account_id: session.accountId })
    },
  }
}

export type Auth = ReturnType<typeof createAuth>
