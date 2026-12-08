import type { ProfileEvents } from "./profile-events"
import { ProfileHub } from "./profile-hub"

// Bun and tests: one hub in the process holds every stream.
export const createInProcessProfileEvents = (hub: ProfileHub = new ProfileHub()): ProfileEvents => ({
  open: async ({ userId, sessionId, profile }) => hub.subscribe(userId, sessionId, profile),
  publish: async (userId, profile) => void hub.publish(userId, profile),
  close: async (userId, scope) => hub.close(userId, scope),
})
