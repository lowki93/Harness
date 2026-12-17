import { createRoute, z } from "@hono/zod-openapi"

import { sessionSecurity } from "../../identity/routes/auth-routes"
import { errorContent } from "../../shared/errors"
import { StravaTag } from "../../shared/openapi-tags"
import { SportTypes } from "../domain/strava-activity"

export const StravaActivity = z
  .object({
    id: z.string().openapi({ description: "Strava's id, as text" }),
    name: z.string(),
    sportType: z.string().openapi({ description: "Strava's sport_type; can be a sport the form does not offer" }),
    startDate: z.iso.datetime().openapi({ description: "UTC instant, ISO 8601" }),
    distance: z.number().openapi({ description: "Meters" }),
    elapsedTime: z.number().int().openapi({ description: "Seconds" }),
    private: z.boolean(),
  })
  .openapi("StravaActivity")

export const StravaActivityList = z.object({ activities: z.array(StravaActivity).max(30) }).openapi("StravaActivityList")

export const listStravaActivitiesRoute = createRoute({
  method: "get",
  tags: [StravaTag],
  path: "/v1/strava/activities",
  security: sessionSecurity,
  responses: {
    200: {
      description: "The caller's 30 latest Strava activities, newest first, private ones included. Read from Strava on every call, never stored",
      content: { "application/json": { schema: StravaActivityList } },
    },
    401: errorContent("There is no valid session"),
    409: errorContent("The caller has no Strava connection (strava_not_connected) or Strava ended it and it was removed (strava_connection_ended)"),
    503: errorContent("Strava is not configured, did not answer, answered an error or is over quota (strava_unavailable)"),
  },
})

export const CreateStravaActivityRequest = z
  .object({
    name: z.string().trim().min(1).max(255),
    sportType: z.enum(SportTypes),
    startDate: z.iso.datetime({ offset: true }).openapi({ description: "ISO 8601 with an offset (Z or +hh:mm); at most 5 minutes in the future" }),
    elapsedTime: z.number().int().positive().openapi({ description: "Seconds" }),
    distance: z.number().min(0).optional().openapi({ description: "Meters" }),
    description: z.string().max(2000).optional(),
  })
  .openapi("CreateStravaActivityRequest")

export const createStravaActivityRoute = createRoute({
  method: "post",
  tags: [StravaTag],
  path: "/v1/strava/activities",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: CreateStravaActivityRequest } } } },
  responses: {
    201: { description: "The manual activity was created on Strava", content: { "application/json": { schema: StravaActivity } } },
    400: errorContent("The body is invalid (invalid_input)"),
    401: errorContent("There is no valid session"),
    409: errorContent("The caller has no Strava connection (strava_not_connected) or Strava ended it and it was removed (strava_connection_ended)"),
    503: errorContent("Strava is not configured, did not answer, refused the activity or is over quota (strava_unavailable)"),
  },
})
