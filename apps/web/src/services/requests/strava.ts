import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

export type StravaStatus = components["schemas"]["StravaStatus"]
export type StravaConnectionRequest = components["schemas"]["StravaConnectionRequest"]

export const stravaKey = ["strava"] as const

export const fetchStravaStatus = () => unwrap(apiClient.GET("/v1/strava"))

export const connectStrava = (body: StravaConnectionRequest) => unwrapNoContent(apiClient.POST("/v1/strava/connection", { body }))

export const disconnectStrava = () => unwrapNoContent(apiClient.DELETE("/v1/strava/connection"))

// The connection state is read from the API on every open (AC20). Not kept once the page is gone, so another user never sees it.
export const stravaQuery = {
  queryKey: stravaKey,
  queryFn: fetchStravaStatus,
  retry: false,
  gcTime: 0,
}
