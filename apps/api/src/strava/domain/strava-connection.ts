// A User's link to their Strava account (D5): one per User. Both tokens are stored sealed (D23), never in clear.
export interface StravaConnection {
  readonly userId: string
  readonly athleteId: string
  // Ciphertext of the short-lived access token.
  readonly accessToken: string
  // Ciphertext of the refresh token.
  readonly refreshToken: string
  readonly expiresAt: Date
  // Strava's comma-separated granted scopes.
  readonly scope: string
  readonly createdAt: Date
  readonly updatedAt: Date
}

export interface NewStravaConnection {
  readonly userId: string
  readonly athleteId: string
  readonly accessToken: string
  readonly refreshToken: string
  readonly expiresAt: Date
  readonly scope: string
  readonly now: Date
}
