import type { OpenAPIHono } from "@hono/zod-openapi"
import type { MiddlewareHandler } from "hono"

import type { SessionEnv } from "../identity/controllers/session-middleware"
import type { StravaConfig } from "../shared/config"
import type { Background } from "../shared/request-pool"
import type { StravaClient } from "../shared/strava-client"
import { createConnectionController } from "./controllers/connection-controller"
import type { StravaConnectionRepository } from "./repositories/strava-connection-repository"
import { connectStravaRoute, disconnectStravaRoute, getStravaStatusRoute } from "./routes/connection-routes"
import { createConnectionService } from "./services/connection-service"

export interface StravaDependencies {
  readonly config: StravaConfig
  readonly connectionRepository: StravaConnectionRepository
  readonly appBaseUrl: string
  readonly strava: StravaClient
  readonly now: () => Date
  readonly background?: Background
}

// Wires the Strava context (D30). Its routes register after identity, whose session middleware they receive.
export const createStrava = ({ config, connectionRepository, appBaseUrl, strava, now, background }: StravaDependencies) => {
  const connectionController = createConnectionController(
    createConnectionService({
      config,
      connections: connectionRepository,
      appBaseUrl,
      strava,
      now,
      ...(background === undefined ? {} : { background }),
    }),
  )

  return {
    register: (app: OpenAPIHono<SessionEnv>, requireSession: MiddlewareHandler<SessionEnv>) => {
      // The wildcard also covers /v1/strava itself, and answers 401 before any route (AC23).
      app.use("/v1/strava/*", requireSession)
      app.openapi(getStravaStatusRoute, connectionController.status)
      app.openapi(connectStravaRoute, connectionController.connect)
      app.openapi(disconnectStravaRoute, connectionController.disconnect)
    },
  }
}
