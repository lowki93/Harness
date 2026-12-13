// What the notifications context hands to a push provider. Implementations never throw: a push problem must not fail
// the action that caused the notification (D32, D35). The data-only message is built by the app into a localized
// notification, so it carries identifiers and labels, never text.

export interface PushData {
  readonly notificationId: string
  readonly type: string
  readonly deviceLabel: string | null
  readonly actorDeviceLabel: string | null
}

export type PushFailureReason = "unregistered" | "rejected" | "unreachable" | "timeout"

// `status` is the HTTP status the provider answered, when it answered at all: it is logged, never the body.
export type PushResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: PushFailureReason; readonly status?: string }

export interface PushSender {
  // False when no provider is configured: callers then skip reading registrations at all (AC29).
  readonly enabled: boolean
  readonly send: (input: { readonly token: string; readonly data: PushData }) => Promise<PushResult>
}

export const disabledPushSender: PushSender = {
  enabled: false,
  send: async () => ({ ok: false, reason: "rejected" }),
}
