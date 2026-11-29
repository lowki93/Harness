import type { User, UserWithPasswordHash } from "../domain/user"

// Port between the user rules and persistence. Emails arrive already trimmed and lower-cased.
export interface UserRepository {
  readonly create: (input: {
    readonly email: string
    readonly passwordHash: string
    readonly now: Date
  }) => Promise<User | "email_taken">
  readonly findByEmail: (email: string) => Promise<UserWithPasswordHash | undefined>
}
