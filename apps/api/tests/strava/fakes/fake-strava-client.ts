import type { NewStravaActivityInput, StravaActivity, StravaClient, StravaExchange, StravaOutcome, StravaTokens } from "../../../src/shared/strava-client"

export const okExchange: StravaExchange = {
  accessToken: "access-from-exchange",
  refreshToken: "refresh-from-exchange",
  expiresAt: new Date("2026-01-01T06:00:00Z"),
  athleteId: "9001",
}

export const okActivity: StravaActivity = {
  id: "9876543210",
  name: "Morning run",
  sportType: "Run",
  startDate: "2026-01-01T08:00:00Z",
  distance: 5000,
  elapsedTime: 1800,
  private: false,
}

// In-memory StravaClient (D25): answers come from the test, every call is recorded. No network.
export const createFakeStravaClient = (
  answers: {
    readonly exchangeCode?: (code: string) => StravaOutcome<StravaExchange>
    readonly refresh?: (refreshToken: string) => StravaOutcome<StravaTokens>
    readonly revoke?: (token: string) => StravaOutcome<null>
    readonly listActivities?: (accessToken: string) => StravaOutcome<readonly StravaActivity[]>
    readonly createActivity?: (accessToken: string, activity: NewStravaActivityInput) => StravaOutcome<StravaActivity>
  } = {},
) => {
  const exchanged: string[] = []
  const refreshed: string[] = []
  const revoked: string[] = []
  const listed: string[] = []
  const created: { readonly accessToken: string; readonly activity: NewStravaActivityInput }[] = []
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
    listActivities: async (accessToken) => {
      listed.push(accessToken)
      return (answers.listActivities ?? (() => ({ kind: "ok", data: [okActivity] })))(accessToken)
    },
    createActivity: async (accessToken, activity) => {
      created.push({ accessToken, activity })
      return (answers.createActivity ?? ((_, input) => ({ kind: "ok", data: { ...okActivity, name: input.name } })))(accessToken, activity)
    },
  }
  return { client, exchanged, refreshed, revoked, listed, created }
}
