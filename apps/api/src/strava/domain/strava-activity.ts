// The sports the Add activity form offers (D13): a subset of Strava's `sport_type` values.
export const SportTypes = ["Run", "Ride", "Swim", "Walk", "Hike", "Workout", "WeightTraining", "Yoga"] as const

export type SportType = (typeof SportTypes)[number]

export type { StravaActivity } from "../../shared/strava-client"

export interface NewStravaActivity {
  readonly name: string
  readonly sportType: SportType
  // ISO 8601 with an offset.
  readonly startDate: string
  readonly elapsedTime: number
  readonly distance?: number | undefined
  readonly description?: string | undefined
}

// A start up to 5 minutes ahead is accepted for client clock skew; the form blocks any future start (D32).
export const FutureToleranceMs = 5 * 60_000

export const isTooFarInFuture = (startDate: string, now: Date): boolean => Date.parse(startDate) > now.getTime() + FutureToleranceMs

// Strava's `start_date_local` is the wall-clock time where the activity happened, without an offset (D28): the date and time
// as the client wrote them, seconds kept, fraction and offset dropped.
export const localStartDate = (startDate: string): string => {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(startDate)
  if (match === null) throw new Error("startDate is not an ISO 8601 date and time")
  const [, date, hours, minutes, seconds = "00"] = match
  return `${date}T${hours}:${minutes}:${seconds}`
}
