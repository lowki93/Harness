import type { StoredSession } from "../domain/session"

// Port between the session rules and persistence. The token is stored only as its hash.
export interface SessionRepository {
  readonly create: (input: { readonly userId: string; readonly tokenHash: string; readonly now: Date }) => Promise<void>
  readonly findByTokenHash: (tokenHash: string) => Promise<StoredSession | undefined>
  readonly touch: (sessionId: string, now: Date) => Promise<void>
  readonly delete: (sessionId: string) => Promise<void>
}
