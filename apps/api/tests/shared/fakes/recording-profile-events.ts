import type { ProfileEventData, ProfileEvents, StreamScope } from "../../../src/shared/profile-events"

// A ProfileEvents that keeps every publish and close, so a service test reads what was sent. `failWith` makes both throw.
export const createRecordingProfileEvents = () => {
  const published: { readonly userId: string; readonly profile: ProfileEventData }[] = []
  const closed: { readonly userId: string; readonly scope: StreamScope }[] = []
  let failure: Error | undefined
  const events: ProfileEvents = {
    open: async () => new ReadableStream<Uint8Array>({ start: (controller) => controller.close() }),
    publish: async (userId, profile) => {
      if (failure !== undefined) throw failure
      published.push({ userId, profile })
    },
    close: async (userId, scope) => {
      if (failure !== undefined) throw failure
      closed.push({ userId, scope })
    },
  }
  return {
    events,
    published,
    closed,
    failWith: (error: Error) => {
      failure = error
    },
  }
}
