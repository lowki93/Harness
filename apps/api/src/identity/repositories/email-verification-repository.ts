import type { StoredVerification } from "../domain/verification"

// Port for the pending code of an unverified user: one row per user, only hashes are stored.
export interface EmailVerificationRepository {
  // Upserts by user: a new token or code replaces the row and resets the attempts.
  readonly save: (input: Omit<StoredVerification, "attempts">) => Promise<void>
  readonly findByTokenHash: (tokenHash: string) => Promise<StoredVerification | undefined>
  readonly recordFailedAttempt: (userId: string) => Promise<void>
  readonly delete: (userId: string) => Promise<void>
}
