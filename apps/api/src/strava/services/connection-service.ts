import type { StravaConfig } from "../../shared/config"
import { logInfo } from "../../shared/log"
import type { Background } from "../../shared/request-pool"
import type { StravaClient } from "../../shared/strava-client"
import { createTokenCipher } from "../../shared/token-cipher"
import { STRAVA_SCOPES, stravaAuthorizeUrl } from "../domain/authorize-url"
import type { StravaConnectionRepository } from "../repositories/strava-connection-repository"

export type StravaStatus =
  | { readonly status: "unavailable" }
  | { readonly status: "disconnected"; readonly authorizeUrl: string }
  | { readonly status: "connected" }

export interface ConnectionServiceDependencies {
  readonly config: StravaConfig
  readonly connections: StravaConnectionRepository
  readonly appBaseUrl: string
  readonly strava: StravaClient
  readonly now: () => Date
  // Runs best-effort work after the response (the revoke). Defaults to running it unawaited.
  readonly background?: Background
}

export type ConnectResult = "connected" | "scope_missing" | "invalid_code" | "unavailable"

// What a Strava call needs from the User's connection: a usable access token, or why there is none (D27).
export type AccessTokenResult =
  | { readonly kind: "ok"; readonly accessToken: string }
  | { readonly kind: "not_connected" }
  | { readonly kind: "ended" }
  | { readonly kind: "unavailable" }

// A token this close to its end is refreshed before the call (D27).
const RefreshMarginMs = 5 * 60_000

export const createConnectionService = ({ config, connections, appBaseUrl, strava, now, background = () => {} }: ConnectionServiceDependencies) => {
  const cipher = config.mode === "strava" ? createTokenCipher(config.tokenKey) : undefined

  // The connection is gone for good: Strava no longer honours it (D17, D27).
  const end = async (userId: string): Promise<AccessTokenResult> => {
    await connections.deleteByUserId(userId)
    logInfo("strava_connection_ended", { user_id: userId })
    return { kind: "ended" }
  }

  return {
    // Unavailable when the server has no Strava app (AC2), connected when the User has a row (AC20), else the way to connect (AC3, AC4).
    status: async (userId: string): Promise<StravaStatus> => {
      if (config.mode === "disabled") return { status: "unavailable" }
      if ((await connections.findByUserId(userId)) !== undefined) return { status: "connected" }
      return { status: "disconnected", authorizeUrl: stravaAuthorizeUrl({ clientId: config.clientId, appBaseUrl }) }
    },

    // Exchanges the code Strava gave the web and stores the tokens sealed. Both scopes are required (D11, D28): a missing
    // one is refused before Strava is called, so nothing is stored and the code is not spent.
    connect: async (userId: string, { code, scope }: { readonly code: string; readonly scope: string }): Promise<ConnectResult> => {
      if (cipher === undefined) return "unavailable"
      const granted = scope.split(",").map((entry) => entry.trim())
      if (!STRAVA_SCOPES.every((required) => granted.includes(required))) return "scope_missing"
      const outcome = await strava.exchangeCode(code)
      if (outcome.kind === "unavailable") return "unavailable"
      if (outcome.kind !== "ok") return "invalid_code"
      const { accessToken, refreshToken, expiresAt, athleteId } = outcome.data
      await connections.upsert({
        userId,
        athleteId,
        accessToken: await cipher.seal(accessToken, userId),
        refreshToken: await cipher.seal(refreshToken, userId),
        expiresAt,
        scope,
        now: now(),
      })
      logInfo("strava_connected", { user_id: userId })
      return "connected"
    },

    // The Harness side comes first: the row is deleted, then Strava is asked to revoke in the background, best-effort (D18).
    disconnect: async (userId: string): Promise<"disconnected" | "unavailable"> => {
      if (cipher === undefined) return "unavailable"
      const connection = await connections.findByUserId(userId)
      if (connection === undefined) return "disconnected"
      await connections.deleteByUserId(userId)
      logInfo("strava_disconnected", { user_id: userId })
      background(
        (async () => {
          const token = await cipher.open(connection.accessToken, userId)
          if (token === undefined) return
          const outcome = await strava.revoke(token)
          if (outcome.kind === "ok") return
          logInfo("strava_revoke_failed", { user_id: userId, result: outcome.kind })
        })().catch(() => logInfo("strava_revoke_failed", { user_id: userId, result: "error" })),
      )
      return "disconnected"
    },

    // A valid access token for the User, refreshed when it ends within 5 minutes and the rotated pair stored (D27).
    // A refresh Strava refuses may only mean a concurrent request rotated it first: the row is read once more, and only a
    // refusal against an unchanged row ends the connection.
    accessToken: async (userId: string): Promise<AccessTokenResult> => {
      if (cipher === undefined) return { kind: "unavailable" }
      const connection = await connections.findByUserId(userId)
      if (connection === undefined) return { kind: "not_connected" }
      if (connection.expiresAt.getTime() - now().getTime() >= RefreshMarginMs) {
        const accessToken = await cipher.open(connection.accessToken, userId)
        return accessToken === undefined ? end(userId) : { kind: "ok", accessToken }
      }
      const refreshToken = await cipher.open(connection.refreshToken, userId)
      if (refreshToken === undefined) return end(userId)
      const outcome = await strava.refresh(refreshToken)
      if (outcome.kind === "unavailable") return { kind: "unavailable" }
      if (outcome.kind === "ok") {
        await connections.upsert({
          userId,
          athleteId: connection.athleteId,
          accessToken: await cipher.seal(outcome.data.accessToken, userId),
          refreshToken: await cipher.seal(outcome.data.refreshToken, userId),
          expiresAt: outcome.data.expiresAt,
          scope: connection.scope,
          now: now(),
        })
        return { kind: "ok", accessToken: outcome.data.accessToken }
      }
      const latest = await connections.findByUserId(userId)
      if (latest === undefined || latest.refreshToken === connection.refreshToken) return end(userId)
      const accessToken = await cipher.open(latest.accessToken, userId)
      return accessToken === undefined ? end(userId) : { kind: "ok", accessToken }
    },
  }
}

export type ConnectionService = ReturnType<typeof createConnectionService>
