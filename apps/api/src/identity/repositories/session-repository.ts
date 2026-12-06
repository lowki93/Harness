import type { ActiveSession, StoredSession } from "../domain/session"

// Port between the session rules and persistence. The token is stored only as its hash.
export interface SessionRepository {
  // Inserts only while the user still has `expectedPasswordHash`, so a password change that commits after the
  // credentials were checked cannot be followed by a new session. Answers false when nothing was inserted.
  readonly create: (input: {
    readonly userId: string
    readonly tokenHash: string
    readonly now: Date
    readonly expectedPasswordHash: string
    readonly deviceLabel: string | null
  }) => Promise<boolean>
  readonly findByTokenHash: (tokenHash: string) => Promise<StoredSession | undefined>
  // The user's sessions last used at or after `since`, in no particular order.
  readonly listActive: (userId: string, since: Date) => Promise<readonly ActiveSession[]>
  readonly touch: (sessionId: string, now: Date) => Promise<void>
  readonly delete: (sessionId: string) => Promise<void>
  // Deletes the session only when it belongs to the user; answers how many rows went (0 or 1).
  readonly deleteForUser: (userId: string, sessionId: string) => Promise<number>
  // Revokes every session of the user except the one the caller keeps (D9); answers how many went.
  readonly deleteOthers: (userId: string, keepSessionId: string) => Promise<number>
}
