import type { PushRegistrationRepository } from "../repositories/push-registration-repository"

export interface PushRegistrationServiceDependencies {
  readonly registrations: PushRegistrationRepository
  readonly now: () => Date
}

// The FCM token of the Device making the request (AC23). The owner always comes from the authenticated session, never from input.
export const createPushRegistrationService = ({ registrations, now }: PushRegistrationServiceDependencies) => ({
  // Answers false when the session ended while the request ran: there is nothing to register for.
  register: (session: { readonly sessionId: string; readonly userId: string }, token: string) =>
    registrations.upsert({ sessionId: session.sessionId, userId: session.userId, token, now: now() }),

  unregister: (sessionId: string) => registrations.remove(sessionId),
})

export type PushRegistrationService = ReturnType<typeof createPushRegistrationService>
