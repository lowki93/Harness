// A stored FCM token and the session it belongs to.
export interface PushRegistration {
  readonly sessionId: string
  readonly token: string
}

// Port over the push tokens (AC23-AC25). One token per session; a token is held by one session at most. A registration
// lives and dies with its session, so every way a session ends drops its token (ADR-0028).
export interface PushRegistrationRepository {
  // Stores the token for the session, replacing the session's previous token and taking the token off any other
  // session. `userId` is the session's owner, read from the authenticated session, never from input. Answers false,
  // storing nothing, when the session no longer exists or belongs to another user.
  readonly upsert: (input: {
    readonly sessionId: string
    readonly userId: string
    readonly token: string
    readonly now: Date
  }) => Promise<boolean>
  // Idempotent: nothing to remove is not an error.
  readonly remove: (sessionId: string) => Promise<void>
  // Drops a token FCM answered is dead; leaves a session that has since registered another token alone.
  readonly removeByToken: (token: string) => Promise<void>
  // The user's registrations except the acting session's, in no particular order. A session last used before
  // `activeSince` is expired (ADR-0013) and is left out: an expired Device is no push target (AC23).
  readonly listOthers: (userId: string, exceptSessionId: string, activeSince: Date) => Promise<readonly PushRegistration[]>
}
