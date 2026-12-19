import type { StoredSecondFactorStep } from "../domain/second-factor"

// Port for the pending second factor of a log in: one row per User, shared across Worker isolates (D25). "Live" means
// not expired and still bound to the User's current password. Only hashes are stored.
export interface SecondFactorRepository {
  // Issues a step: upserts by User, so a new token replaces the row and clears its challenge, codes and attempts. Writes
  // only while `passwordHash` is still the User's current password; answers whether it wrote.
  readonly save: (input: {
    readonly userId: string
    readonly tokenHash: string
    readonly passwordHash: string
    readonly expiresAt: Date
  }) => Promise<boolean>
  // The live step of a token, or undefined.
  readonly findLive: (tokenHash: string, now: Date) => Promise<StoredSecondFactorStep | undefined>
  // Stores the challenge of the passkey options on a live step; the step, or undefined when there is none.
  readonly setChallenge: (input: {
    readonly tokenHash: string
    readonly challenge: string
    readonly now: Date
  }) => Promise<StoredSecondFactorStep | undefined>
  // Atomically takes the challenge of a live step: answers the step as it was, with the challenge it held, and clears it,
  // so one challenge serves one assertion. Undefined when there is no live step.
  readonly takeChallenge: (tokenHash: string, now: Date) => Promise<StoredSecondFactorStep | undefined>
  // Replaces the email code of a live step and keeps the attempts, so the cap counts every wrong code of the step; the step, or undefined when there is none.
  readonly setCode: (input: {
    readonly tokenHash: string
    readonly codeHash: string
    readonly now: Date
  }) => Promise<StoredSecondFactorStep | undefined>
  // Atomically counts one code attempt on a live step with fewer than 5 (the count is part of the answer), so parallel
  // guesses cannot share a count (AC10). Undefined when the step is gone, expired or out of attempts.
  readonly consumeAttempt: (tokenHash: string, now: Date) => Promise<StoredSecondFactorStep | undefined>
  // Stores the handoff code of a live step (D26); answers whether it wrote.
  readonly setHandoffCode: (input: {
    readonly tokenHash: string
    readonly handoffCodeHash: string
    readonly now: Date
  }) => Promise<boolean>
  // Atomically deletes a live step: only one caller gets the User back. When a hash is given the step must hold it.
  readonly consume: (input: {
    readonly tokenHash: string
    readonly now: Date
    readonly codeHash?: string
    readonly handoffCodeHash?: string
  }) => Promise<{ readonly userId: string; readonly passwordHash: string } | undefined>
  readonly delete: (userId: string) => Promise<void>
}
