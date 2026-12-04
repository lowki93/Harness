import type { StoredEmailChange } from "../domain/account"

// Port for the pending email change of a User: one row per User, only the hash of the code is stored.
export interface EmailChangeRepository {
  // Upserts by user: a new address and code replace the row and reset the attempts.
  readonly save: (input: Omit<StoredEmailChange, "attempts">) => Promise<void>
  // Replaces the code and expiry in place and resets the attempts. Never creates a row: false when there is none.
  readonly replaceCode: (input: {
    readonly userId: string
    readonly codeHash: string
    readonly expiresAt: Date
  }) => Promise<boolean>
  readonly find: (userId: string) => Promise<StoredEmailChange | undefined>
  // Atomically counts one attempt on a usable row (not expired, fewer than the cap) before the code is compared, so
  // parallel guesses cannot share a count (D25). Undefined when there is no usable row.
  readonly consumeAttempt: (userId: string, now: Date) => Promise<StoredEmailChange | undefined>
  readonly delete: (userId: string) => Promise<void>
}
