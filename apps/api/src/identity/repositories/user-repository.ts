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
}
