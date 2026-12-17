import type { RouteHandler } from "@hono/zod-openapi"

import type { SessionEnv } from "../../identity/controllers/session-middleware"
import type { connectStravaRoute, disconnectStravaRoute, getStravaStatusRoute } from "../routes/connection-routes"
import type { ConnectionService } from "../services/connection-service"

export const createConnectionController = (connectionService: ConnectionService) => {
  const status: RouteHandler<typeof getStravaStatusRoute, SessionEnv> = async (context) =>
    context.json(await connectionService.status(context.get("session").userId, context.req.valid("query").client), 200)

  const connect: RouteHandler<typeof connectStravaRoute, SessionEnv> = async (context) => {
    const result = await connectionService.connect(context.get("session").userId, context.req.valid("json"))
    switch (result) {
      case "connected":
        return context.body(null, 204)
      case "scope_missing":
        return context.json({ code: "strava_scope_missing" as const }, 400)
      case "invalid_code":
        return context.json({ code: "invalid_input" as const }, 400)
      case "unavailable":
        return context.json({ code: "strava_unavailable" as const }, 503)
      default:
        return result satisfies never
    }
  }

  const disconnect: RouteHandler<typeof disconnectStravaRoute, SessionEnv> = async (context) => {
    const result = await connectionService.disconnect(context.get("session").userId)
    return result === "disconnected" ? context.body(null, 204) : context.json({ code: "strava_unavailable" as const }, 503)
  }

  return { status, connect, disconnect }
}
