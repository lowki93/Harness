import type { StoredVerification } from "../domain/verification"

// Outcome of reserving one code attempt: `unusable` is a row that is expired or out of attempts.
export type AttemptReservation =
  | { readonly status: "reserved"; readonly verification: StoredVerification }
  | { readonly status: "unusable"; readonly userId: string }
  | { readonly status: "unknown" }

// Port for the pending code of an unverified user: one row per user, only hashes are stored.
export interface EmailVerificationRepository {
  // Issues a token: upserts by user, so a new token and code replace the row and reset the attempts. Writes only while
  // `passwordHash` is still the user's current password, so an issue for a replaced password is dropped.
  readonly save: (input: Omit<StoredVerification, "attempts">) => Promise<void>
  // Resend: replaces the code and expiry of the row of this token in place and resets the attempts. Never creates a
  // row; undefined when the token is gone (superseded) or its password was replaced.
  readonly replaceCode: (input: {
    readonly tokenHash: string
    readonly codeHash: string
    readonly expiresAt: Date
  }) => Promise<StoredVerification | undefined>
  readonly findByTokenHash: (tokenHash: string) => Promise<StoredVerification | undefined>
  // Atomically counts one attempt on a usable row (not expired, fewer than the cap) before the code is compared, so
  // parallel guesses cannot share a count (AC7, D10).
  readonly consumeAttempt: (tokenHash: string, now: Date) => Promise<AttemptReservation>
  // Atomically deletes a usable row and marks its user verified: only one caller gets the user back (AC5, D23), and
  // a re-sign-up cannot slip between the two writes. The row must still hold the compared code and the user's current
  // password; otherwise it is stale and nothing changes. Returns that password hash, so the caller opens its session
  // bound to it.
  readonly consumeAndVerify: (input: {
    readonly tokenHash: string
    readonly codeHash: string
    readonly now: Date
  }) => Promise<{ readonly userId: string; readonly email: string; readonly passwordHash: string } | undefined>
  readonly delete: (userId: string) => Promise<void>
}
