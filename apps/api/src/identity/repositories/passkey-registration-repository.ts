// Port for the registration challenge of a User: one row per User, so the challenge survives across Worker isolates (D25).
export interface PasskeyRegistrationRepository {
  // Upserts by user: a new challenge replaces the previous one.
  readonly save: (input: { readonly userId: string; readonly challenge: string; readonly expiresAt: Date }) => Promise<void>
  // Atomically takes the challenge: answers it once, while it has not expired; undefined when there is none or it expired.
  readonly consume: (userId: string, now: Date) => Promise<string | undefined>
}
