import type { StravaConfig } from "../../shared/config"
import { stravaAuthorizeUrl } from "../domain/authorize-url"
import type { StravaConnectionRepository } from "../repositories/strava-connection-repository"

export type StravaStatus =
  | { readonly status: "unavailable" }
  | { readonly status: "disconnected"; readonly authorizeUrl: string }
  | { readonly status: "connected" }

export interface ConnectionServiceDependencies {
  readonly config: StravaConfig
  readonly connections: StravaConnectionRepository
  readonly appBaseUrl: string
}

export const createConnectionService = ({ config, connections, appBaseUrl }: ConnectionServiceDependencies) => ({
  // Unavailable when the server has no Strava app (AC2), connected when the User has a row (AC20), else the way to connect (AC3, AC4).
  status: async (userId: string): Promise<StravaStatus> => {
    if (config.mode === "disabled") return { status: "unavailable" }
    if ((await connections.findByUserId(userId)) !== undefined) return { status: "connected" }
    return { status: "disconnected", authorizeUrl: stravaAuthorizeUrl({ clientId: config.clientId, appBaseUrl }) }
  },
})

export type ConnectionService = ReturnType<typeof createConnectionService>
