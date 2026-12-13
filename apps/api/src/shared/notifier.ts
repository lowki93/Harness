// What identity tells the notifications context. Implementations never throw: a notification problem must not fail the
// sign-in or log out that caused it (D32). The default does nothing, so identity runs without the notifications context.

export interface NewSignInEvent {
  readonly userId: string
  readonly email: string
  readonly sessionId: string
  readonly deviceLabel: string | null
  readonly at: Date
}

export interface LoggedOutDevice {
  readonly sessionId: string
  readonly deviceLabel: string | null
}

export interface DevicesLoggedOutEvent {
  readonly userId: string
  readonly email: string
  readonly actorSessionId: string
  readonly actorDeviceLabel: string | null
  // One notification per Device (D23).
  readonly devices: readonly LoggedOutDevice[]
  readonly at: Date
}

export interface Notifier {
  readonly newSignIn: (event: NewSignInEvent) => Promise<void>
  readonly devicesLoggedOut: (event: DevicesLoggedOutEvent) => Promise<void>
}

export const noNotifier: Notifier = {
  newSignIn: async () => {},
  devicesLoggedOut: async () => {},
}
