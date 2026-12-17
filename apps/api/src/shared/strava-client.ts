export interface StravaTokens {
  readonly accessToken: string
  readonly refreshToken: string
  readonly expiresAt: Date
}

export interface StravaExchange extends StravaTokens {
  readonly athleteId: string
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
}

const unavailable: StravaOutcome<never> = { kind: "unavailable", reason: "unreachable", status: "none" }

// Stands in when no client is wired: every call answers unavailable.
export const unavailableStravaClient: StravaClient = {
  exchangeCode: async () => unavailable,
  refresh: async () => unavailable,
  revoke: async () => unavailable,
}
