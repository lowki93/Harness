import type { StoredVerification } from "../domain/verification"

// Outcome of reserving one code attempt: `unusable` is a row that is expired or out of attempts.
export type AttemptReservation =
  | { readonly status: "reserved"; readonly verification: StoredVerification }
  | { readonly status: "unusable"; readonly userId: string }
  | { readonly status: "unknown" }

// Port for the pending code of an unverified user: one row per user, only hashes are stored.
export interface EmailVerificationRepository {
  // Upserts by user: a new token or code replaces the row and resets the attempts.
  readonly save: (input: Omit<StoredVerification, "attempts">) => Promise<void>
  readonly findByTokenHash: (tokenHash: string) => Promise<StoredVerification | undefined>
  // Atomically counts one attempt on a usable row (not expired, fewer than the cap) before the code is compared, so
  // parallel guesses cannot share a count (AC7, D10).
  readonly consumeAttempt: (tokenHash: string, now: Date) => Promise<AttemptReservation>
  // Atomically deletes a usable row and marks its user verified: only one caller gets the user back (AC5, D23), and
  // a re-sign-up cannot slip between the two writes.
  readonly consumeAndVerify: (input: {
    readonly tokenHash: string
    readonly now: Date
  }) => Promise<{ readonly userId: string; readonly email: string } | undefined>
  readonly delete: (userId: string) => Promise<void>
}
