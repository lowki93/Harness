import type { StoredPasswordReset } from "../domain/password-reset"
import type { AttemptReservation } from "./email-verification-repository"

export type PasswordResetReservation =
  | { readonly status: "reserved"; readonly reset: StoredPasswordReset }
  | Exclude<AttemptReservation, { readonly status: "reserved" }>

// Port for the pending reset of a User: one row per User, only hashes are stored.
export interface PasswordResetRepository {
  // Upserts by user: a new token and code replace the row and reset the attempts.
  readonly save: (input: Omit<StoredPasswordReset, "attempts">) => Promise<void>
  // Atomically counts one attempt on a usable row (not expired, fewer than the cap) before the code is compared, so
  // parallel guesses cannot share a count. `unusable` is an expired or burnt row.
  readonly consumeAttempt: (tokenHash: string, now: Date) => Promise<PasswordResetReservation>
  // One transaction (D18): deletes the usable row holding the compared code, sets the new password hash, marks the
  // user verified if not yet, and deletes the user's verification row, pending email change and every session.
  // Only one caller gets the user back; undefined when the row is gone, stale or unusable and nothing changes.
  readonly consume: (input: {
    readonly tokenHash: string
    readonly codeHash: string
    readonly newPasswordHash: string
    readonly now: Date
  }) => Promise<{ readonly userId: string; readonly email: string } | undefined>
}
