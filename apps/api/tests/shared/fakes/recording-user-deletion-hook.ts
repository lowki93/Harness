import type { UserDeletionHook } from "../../../src/shared/user-deletion-hook"

// A hook that records its calls in order, so a test reads when `prepare` and the cleanup ran relative to the delete.
export const createRecordingUserDeletionHook = (events: string[] = []) => {
  const hook: UserDeletionHook = {
    prepare: async (userId) => {
      events.push(`prepare:${userId}`)
      return async () => {
        events.push(`cleanup:${userId}`)
      }
    },
  }
  return { hook, events }
}
