import { logError } from "./log"

export type ProfileEventData = {
  readonly email: string
  readonly username: string | null
  readonly fullName: string | null
  readonly avatarUrl: string | null
}

export type StreamScope =
  | { readonly kind: "session"; readonly sessionId: string } // revoke, logOut
  | { readonly kind: "others"; readonly keepSessionId: string } // revokeOthers, password change
  | { readonly kind: "all" } // password reset, account deletion

export type StreamCloseReason = "client_left" | "lifetime" | "session_ended"

// Fan-out seam (D16): in-process hub on Bun, Durable Object per user on Workers. Never throws: adapters log failures.
export interface ProfileEvents {
  // Stream whose first event is `profile`; pings every 25 s; ends after 30 min.
  readonly open: (input: {
    readonly userId: string
    readonly sessionId: string
    readonly profile: ProfileEventData
  }) => Promise<ReadableStream<Uint8Array>>
  // Sends `profile` to every open stream of the user, the author's included (D4, AC16).
  readonly publish: (userId: string, profile: ProfileEventData) => Promise<void>
  readonly close: (userId: string, scope: StreamScope) => Promise<void>
}

// Default for services: nothing is published and nothing is closed.
export const noProfileEvents: ProfileEvents = {
  open: async () => new ReadableStream<Uint8Array>({ start: (controller) => controller.close() }),
  publish: async () => {},
  close: async () => {},
}

// Services call these: a failing adapter is logged by user id and never fails the write that triggered it (D19, D20).
export const publishProfile = async (events: ProfileEvents, userId: string, profile: ProfileEventData) => {
  try {
    await events.publish(userId, profile)
  } catch (error) {
    logError("profile_event_publish_failed", error, { user_id: userId })
  }
}

export const closeProfileStreams = async (events: ProfileEvents, userId: string, scope: StreamScope) => {
  try {
    await events.close(userId, scope)
  } catch (error) {
    logError("profile_stream_close_failed", error, { user_id: userId })
  }
}
