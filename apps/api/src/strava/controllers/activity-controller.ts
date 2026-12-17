import type { RouteHandler } from "@hono/zod-openapi"

import type { SessionEnv } from "../../identity/controllers/session-middleware"
import type { createStravaActivityRoute, listStravaActivitiesRoute } from "../routes/activity-routes"
import type { ActivityService } from "../services/activity-service"

export const createActivityController = (activityService: ActivityService) => {
  const list: RouteHandler<typeof listStravaActivitiesRoute, SessionEnv> = async (context) => {
    const result = await activityService.list(context.get("session").userId)
    switch (result.kind) {
      case "ok":
        return context.json({ activities: [...result.activities] }, 200)
      case "not_connected":
        return context.json({ code: "strava_not_connected" as const }, 409)
      case "ended":
        return context.json({ code: "strava_connection_ended" as const }, 409)
      case "unavailable":
        return context.json({ code: "strava_unavailable" as const }, 503)
      default:
        return result satisfies never
    }
  }

  const create: RouteHandler<typeof createStravaActivityRoute, SessionEnv> = async (context) => {
    const result = await activityService.create(context.get("session").userId, context.req.valid("json"))
    switch (result.kind) {
      case "ok":
        return context.json(result.activity, 201)
      case "invalid_input":
        return context.json({ code: "invalid_input" as const }, 400)
      case "not_connected":
        return context.json({ code: "strava_not_connected" as const }, 409)
      case "ended":
        return context.json({ code: "strava_connection_ended" as const }, 409)
      case "unavailable":
        return context.json({ code: "strava_unavailable" as const }, 503)
      default:
        return result satisfies never
    }
  }

  return { list, create }
}
