export interface Account {
  readonly id: string
  readonly email: string
}

export interface AccountWithHash extends Account {
  readonly passwordHash: string
}

export interface StoredSession {
  readonly sessionId: string
  readonly accountId: string
  readonly email: string
  readonly lastUsedAt: Date
}

// Port between the auth rules and persistence. Emails arrive already trimmed and lower-cased.
export interface AccountStore {
  readonly createAccount: (input: {
    readonly email: string
    readonly passwordHash: string
    readonly now: Date
  }) => Promise<Account | "email_taken">
  readonly findAccountByEmail: (email: string) => Promise<AccountWithHash | undefined>
  readonly createSession: (input: {
    readonly accountId: string
    readonly tokenHash: string
    readonly now: Date
  }) => Promise<void>
  readonly findSessionByTokenHash: (tokenHash: string) => Promise<StoredSession | undefined>
  readonly touchSession: (sessionId: string, now: Date) => Promise<void>
  readonly deleteSession: (sessionId: string) => Promise<void>
}
