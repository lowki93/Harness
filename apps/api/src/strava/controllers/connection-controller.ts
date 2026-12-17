import type { RouteHandler } from "@hono/zod-openapi"

import type { SessionEnv } from "../../identity/controllers/session-middleware"
import type { getStravaStatusRoute } from "../routes/connection-routes"
import type { ConnectionService } from "../services/connection-service"

export const createConnectionController = (connectionService: ConnectionService) => {
  const status: RouteHandler<typeof getStravaStatusRoute, SessionEnv> = async (context) =>
    context.json(await connectionService.status(context.get("session").userId), 200)

  return { status }
}
