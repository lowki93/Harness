export interface StravaTokens {
  readonly accessToken: string
  readonly refreshToken: string
  readonly expiresAt: Date
}

export interface StravaExchange extends StravaTokens {
  readonly athleteId: string
}

// An activity as the list shows it. Read from Strava on each call and never stored (D25).
export interface StravaActivity {
  readonly id: string
  readonly name: string
  // Strava's `sport_type`, which can name sports beyond the form's eight.
  readonly sportType: string
  // UTC instant, ISO 8601.
  readonly startDate: string
  // Meters.
  readonly distance: number
  // Seconds.
  readonly elapsedTime: number
  readonly private: boolean
}

// A manual activity to create (D3). `startDateLocal` is the wall-clock time without an offset, as Strava's `start_date_local`.
export interface NewStravaActivityInput {
  readonly name: string
  readonly sportType: string
  readonly startDateLocal: string
  readonly elapsedTime: number
  readonly distance?: number | undefined
  readonly description?: string | undefined
}

export type StravaFailureReason = "timeout" | "unreachable" | "rate_limited" | "server_error" | "malformed"

// Every call resolves to one of these and never throws (D25): 401 is `unauthorized`, any other 4xx but 429 is
// `rejected`, and a 429, a 5xx, a timeout or a network error is `unavailable`.
export type StravaOutcome<Data> =
  | { readonly kind: "ok"; readonly data: Data }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "rejected" }
  | { readonly kind: "unavailable"; readonly reason: StravaFailureReason; readonly status: string }

// Port over Strava's HTTP API (D25, D34). The fetch adapter is `createStravaHttpClient`.
export interface StravaClient {
  readonly exchangeCode: (code: string) => Promise<StravaOutcome<StravaExchange>>
  readonly refresh: (refreshToken: string) => Promise<StravaOutcome<StravaTokens>>
  // Revokes the grant: the refresh token never expires, so it always names it (D18).
  readonly revoke: (refreshToken: string) => Promise<StravaOutcome<null>>
  // The athlete's 30 latest activities, newest first, private ones included (D12).
  readonly listActivities: (accessToken: string) => Promise<StravaOutcome<readonly StravaActivity[]>>
  readonly createActivity: (accessToken: string, activity: NewStravaActivityInput) => Promise<StravaOutcome<StravaActivity>>
}

const unavailable: StravaOutcome<never> = { kind: "unavailable", reason: "unreachable", status: "none" }

// Stands in when no client is wired: every call answers unavailable.
export const unavailableStravaClient: StravaClient = {
  exchangeCode: async () => unavailable,
  refresh: async () => unavailable,
  revoke: async () => unavailable,
  listActivities: async () => unavailable,
  createActivity: async () => unavailable,
}
