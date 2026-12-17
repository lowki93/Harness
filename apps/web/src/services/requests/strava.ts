import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

export type StravaStatus = components["schemas"]["StravaStatus"]
export type StravaConnectionRequest = components["schemas"]["StravaConnectionRequest"]

export type StravaActivity = components["schemas"]["StravaActivity"]
export type CreateStravaActivityRequest = components["schemas"]["CreateStravaActivityRequest"]

export const stravaKey = ["strava"] as const
export const stravaActivitiesKey = ["strava-activities"] as const

export const fetchStravaStatus = () => unwrap(apiClient.GET("/v1/strava"))

export const fetchStravaActivities = () => unwrap(apiClient.GET("/v1/strava/activities"))

export const createStravaActivity = (body: CreateStravaActivityRequest) => unwrap(apiClient.POST("/v1/strava/activities", { body }))

export const connectStrava = (body: StravaConnectionRequest) => unwrapNoContent(apiClient.POST("/v1/strava/connection", { body }))

export const disconnectStrava = () => unwrapNoContent(apiClient.DELETE("/v1/strava/connection"))

// The connection state is read from the API on every open (AC20). Not kept once the page is gone, so another user never sees it.
export const stravaQuery = {
  queryKey: stravaKey,
  queryFn: fetchStravaStatus,
  retry: false,
  gcTime: 0,
}

// The list is read on every open (AC11) and not kept once the page is gone, so another user never sees it (AC23).
export const stravaActivitiesQuery = {
  queryKey: stravaActivitiesKey,
  queryFn: fetchStravaActivities,
  retry: false,
  gcTime: 0,
}
