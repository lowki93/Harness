import type { NewStravaConnection, StravaConnection } from "../domain/strava-connection"

// Port over the Strava connections (AC19, AC20). One row per User, which cascades away with the User.
export interface StravaConnectionRepository {
  // Creates the User's connection or replaces it; the creation date of an existing row is kept.
  readonly upsert: (connection: NewStravaConnection) => Promise<void>
  readonly findByUserId: (userId: string) => Promise<StravaConnection | undefined>
  // Idempotent: nothing to delete is not an error.
  readonly deleteByUserId: (userId: string) => Promise<void>
}
