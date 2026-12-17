import type { StravaClient, StravaOutcome } from "../../shared/strava-client"
import { isTooFarInFuture, localStartDate, type NewStravaActivity, type StravaActivity } from "../domain/strava-activity"
import { logStravaOutcome, type ConnectionService } from "./connection-service"

export interface ActivityServiceDependencies {
  readonly connection: ConnectionService
  readonly strava: StravaClient
  readonly now: () => Date
}

// Why a call produced no activity: no connection (D31), a connection Strava ended (D17), or Strava is not usable (D31).
type Failure = { readonly kind: "not_connected" } | { readonly kind: "ended" } | { readonly kind: "unavailable" }

export type ListActivitiesResult = { readonly kind: "ok"; readonly activities: readonly StravaActivity[] } | Failure
export type CreateActivityResult =
  | { readonly kind: "ok"; readonly activity: StravaActivity }
  | { readonly kind: "invalid_input" }
  | Failure

// Reads and creates the User's activities on Strava. Nothing is stored (D25): every call goes to Strava with the User's own token.
export const createActivityService = ({ connection, strava, now }: ActivityServiceDependencies) => {
  // Gets the User's access token, makes the call and maps what Strava answered. A 401 ends the connection (D17).
  const call = async <Data>(
    userId: string,
    name: string,
    request: (accessToken: string) => Promise<StravaOutcome<Data>>,
  ): Promise<{ readonly kind: "ok"; readonly data: Data } | Failure> => {
    const token = await connection.accessToken(userId)
    if (token.kind !== "ok") return token
    const outcome = await request(token.accessToken)
    logStravaOutcome(userId, name, outcome)
    if (outcome.kind === "ok") return outcome
    if (outcome.kind !== "unauthorized") return { kind: "unavailable" }
    const ended = await connection.endConnection(userId, token.accessToken)
    return ended.kind === "ended" || ended.kind === "not_connected" ? { kind: ended.kind } : { kind: "unavailable" }
  }

  return {
    list: async (userId: string): Promise<ListActivitiesResult> => {
      const result = await call(userId, "list_activities", strava.listActivities)
      return result.kind === "ok" ? { kind: "ok", activities: result.data } : result
    },

    // The input is already shaped by the route; the one rule that needs a clock is checked here (D28, D32).
    create: async (userId: string, activity: NewStravaActivity): Promise<CreateActivityResult> => {
      if (isTooFarInFuture(activity.startDate, now())) return { kind: "invalid_input" }
      const { startDate, ...rest } = activity
      const result = await call(userId, "create_activity", (accessToken) =>
        strava.createActivity(accessToken, { ...rest, startDateLocal: localStartDate(startDate) }),
      )
      return result.kind === "ok" ? { kind: "ok", activity: result.data } : result
    },
  }
}

export type ActivityService = ReturnType<typeof createActivityService>
