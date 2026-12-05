import type { User, UserWithPasswordHash } from "../domain/user"

// Port between the user rules and persistence. Emails arrive already trimmed and lower-cased.
export interface UserRepository {
  // Creates an unverified user.
  readonly create: (input: {
    readonly email: string
    readonly passwordHash: string
    readonly now: Date
  }) => Promise<User | "email_taken">
  readonly findByEmail: (email: string) => Promise<UserWithPasswordHash | undefined>
  readonly findById: (id: string) => Promise<UserWithPasswordHash | undefined>
  // Only the holder of an unconfirmed address can be replaced (D9): false when no row was updated (verified user).
  readonly replaceUnverifiedPassword: (input: { readonly id: string; readonly passwordHash: string }) => Promise<boolean>
  // Writes the new hash only where the stored hash is still `currentHash` (D25): false when it changed meanwhile.
  readonly updatePassword: (input: {
    readonly id: string
    readonly currentHash: string
    readonly newHash: string
  }) => Promise<boolean>
  // Changes the email of the user; the unique index is the final arbiter (D25): a violation answers email_taken.
  readonly updateEmail: (input: { readonly id: string; readonly email: string }) => Promise<User | "email_taken">
  // Removes the holder of the email only while it is unverified (D15), with its pending rows. Never a verified one.
  readonly deleteUnverifiedByEmail: (email: string) => Promise<void>
  // Erases the user with every attached row (sessions, codes, pending change, reset): true when a row was removed.
  readonly deleteById: (id: string) => Promise<boolean>
}
