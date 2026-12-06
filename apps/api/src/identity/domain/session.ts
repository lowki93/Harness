export interface StoredSession {
  readonly sessionId: string
  readonly userId: string
  readonly email: string
  readonly lastUsedAt: Date
}

// A session as listed to its owner: only the label, never the token hash.
export interface ActiveSession {
  readonly sessionId: string
  readonly deviceLabel: string | null
  readonly createdAt: Date
  readonly lastUsedAt: Date
}

export interface AuthenticatedSession {
  readonly sessionId: string
  readonly userId: string
  readonly email: string
  readonly token: string
  // True when last_used_at was written, so the caller renews the cookie (D29).
  readonly renewed: boolean
}
