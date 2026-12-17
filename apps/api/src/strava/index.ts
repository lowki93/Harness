import type { OpenAPIHono } from "@hono/zod-openapi"
import type { MiddlewareHandler } from "hono"

import type { SessionEnv } from "../identity/controllers/session-middleware"
import type { StravaConfig } from "../shared/config"
import { createConnectionController } from "./controllers/connection-controller"
import type { StravaConnectionRepository } from "./repositories/strava-connection-repository"
import { getStravaStatusRoute } from "./routes/connection-routes"
import { createConnectionService } from "./services/connection-service"

export interface StravaDependencies {
  readonly config: StravaConfig
  readonly connectionRepository: StravaConnectionRepository
  readonly appBaseUrl: string
}

// Wires the Strava context (D30). Its routes register after identity, whose session middleware they receive.
export const createStrava = ({ config, connectionRepository, appBaseUrl }: StravaDependencies) => {
  const connectionController = createConnectionController(
    createConnectionService({ config, connections: connectionRepository, appBaseUrl }),
  )

  return {
    register: (app: OpenAPIHono<SessionEnv>, requireSession: MiddlewareHandler<SessionEnv>) => {
      // The wildcard also covers /v1/strava itself, and answers 401 before any route (AC23).
      app.use("/v1/strava/*", requireSession)
      app.openapi(getStravaStatusRoute, connectionController.status)
    },
  }
}
