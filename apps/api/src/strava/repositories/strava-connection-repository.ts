import type { NewStravaConnection, StravaConnection } from "../domain/strava-connection"

// Port over the Strava connections (AC19, AC20). One row per User, which cascades away with the User.
export interface StravaConnectionRepository {
  // Creates the User's connection or replaces it; the creation date of an existing row is kept.
  readonly upsert: (connection: NewStravaConnection) => Promise<void>
  // Stores a rotated token pair only while the row still holds `previousRefreshToken` (the one the refresh used). Never
  // creates a row. Returns whether a row changed: false means the connection ended or a newer pair already replaced it.
  readonly replaceTokens: (replacement: {
    readonly userId: string
    readonly previousRefreshToken: string
    readonly accessToken: string
    readonly refreshToken: string
    readonly expiresAt: Date
    readonly now: Date
  }) => Promise<boolean>
  readonly findByUserId: (userId: string) => Promise<StravaConnection | undefined>
  // Idempotent: nothing to delete is not an error. Returns the row that was removed, so the caller acts on what really went.
  readonly deleteByUserId: (userId: string) => Promise<StravaConnection | undefined>
  // Deletes the row only while it still holds that refresh token, so a newer pair is never removed. Returns whether a row went.
  readonly deleteByRefreshToken: (target: { readonly userId: string; readonly refreshToken: string }) => Promise<boolean>
}
