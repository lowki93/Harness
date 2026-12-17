import type { StravaClient, StravaExchange, StravaOutcome, StravaTokens } from "../../../src/shared/strava-client"

export const okExchange: StravaExchange = {
  accessToken: "access-from-exchange",
  refreshToken: "refresh-from-exchange",
  expiresAt: new Date("2026-01-01T06:00:00Z"),
  athleteId: "9001",
}

// In-memory StravaClient (D25): answers come from the test, every call is recorded. No network.
export const createFakeStravaClient = (
  answers: {
    readonly exchangeCode?: (code: string) => StravaOutcome<StravaExchange>
    readonly refresh?: (refreshToken: string) => StravaOutcome<StravaTokens>
    readonly revoke?: (token: string) => StravaOutcome<null>
  } = {},
) => {
  const exchanged: string[] = []
  const refreshed: string[] = []
  const revoked: string[] = []
  const client: StravaClient = {
    exchangeCode: async (code) => {
      exchanged.push(code)
      return (answers.exchangeCode ?? (() => ({ kind: "ok", data: okExchange })))(code)
    },
    refresh: async (refreshToken) => {
      refreshed.push(refreshToken)
      return (answers.refresh ?? (() => ({ kind: "rejected" })))(refreshToken)
    },
    revoke: async (token) => {
      revoked.push(token)
      return (answers.revoke ?? (() => ({ kind: "ok", data: null })))(token)
    },
  }
  return { client, exchanged, refreshed, revoked }
}
