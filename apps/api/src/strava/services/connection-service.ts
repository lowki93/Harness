import type { StravaConfig } from "../../shared/config"
import { logError, logInfo } from "../../shared/log"
import type { Background } from "../../shared/request-pool"
import type { StravaClient, StravaOutcome } from "../../shared/strava-client"
import { createTokenCipher } from "../../shared/token-cipher"
import { noCleanup } from "../../shared/user-deletion-hook"
import { STRAVA_SCOPES, stravaAuthorizeUrl, type StravaClientKind } from "../domain/authorize-url"
import type { StravaConnection } from "../domain/strava-connection"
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

// One error event per Strava failure, with the User (D29). Only the call, reason and status are logged, never a token or code.
export const logStravaOutcome = (userId: string, call: string, outcome: StravaOutcome<unknown>) => {
  if (outcome.kind === "unavailable") {
    logError("strava_call_failed", outcome.reason, { user_id: userId, call, reason: outcome.reason, status: outcome.status })
  } else if (outcome.kind !== "ok") {
    logError("strava_call_refused", outcome.kind, { user_id: userId, call, result: outcome.kind })
  }
}

export const createConnectionService = ({ config, connections, appBaseUrl, strava, now, background = () => {} }: ConnectionServiceDependencies) => {
  const cipher = config.mode === "strava" ? createTokenCipher(config.tokenKey) : undefined

  // The connection is gone for good: Strava no longer honours it (D17, D27). Only the row that was read goes: a newer pair
  // stored in the meantime stays.
  // When the delete removed nothing, the row changed meanwhile: it is gone (disconnected) or a newer pair replaced it.
  const end = async (userId: string, refreshToken: string): Promise<AccessTokenResult> => {
    if (await connections.deleteByRefreshToken({ userId, refreshToken })) {
      logInfo("strava_connection_ended", { user_id: userId })
      return { kind: "ended" }
    }
    const latest = await connections.findByUserId(userId)
    return latest === undefined ? { kind: "not_connected" } : usable(userId, latest)
  }

  const usable = async (userId: string, connection: StravaConnection): Promise<AccessTokenResult> => {
    const accessToken = await cipher?.open(connection.accessToken, userId)
    return accessToken === undefined ? end(userId, connection.refreshToken) : { kind: "ok", accessToken }
  }

  // Asks Strava to revoke the grant, best-effort (D18). The refresh token never expires, so it always names the grant.
  // A token that cannot be opened (a changed key, a corrupt row) leaves the grant live, so it is logged. Never throws.
  const revoke = (userId: string, token: () => Promise<string | undefined>): Promise<void> =>
    (async () => {
      const refreshToken = await token()
      if (refreshToken === undefined) {
        logError("strava_revoke_failed", "unreadable", { user_id: userId, result: "unreadable" })
        return
      }
      const outcome = await strava.revoke(refreshToken)
      if (outcome.kind === "ok") return
      logError("strava_revoke_failed", outcome.kind, { user_id: userId, result: outcome.kind })
    })().catch((error: unknown) => logError("strava_revoke_failed", error, { user_id: userId, result: "error" }))

  const revokeLater = (userId: string, token: () => Promise<string | undefined>) => background(revoke(userId, token))

  return {
    // Unavailable when the server has no Strava app (AC2), connected when the User has a row (AC20), else the way to connect (AC3, AC4).
    status: async (userId: string, client?: StravaClientKind): Promise<StravaStatus> => {
      if (config.mode === "disabled") return { status: "unavailable" }
      if ((await connections.findByUserId(userId)) !== undefined) return { status: "connected" }
      return { status: "disconnected", authorizeUrl: stravaAuthorizeUrl({ clientId: config.clientId, appBaseUrl, client }) }
    },

    // Exchanges the code Strava gave the web and stores the tokens sealed. Both scopes are required (D11, D28): a missing
    // one is refused before Strava is called, so nothing is stored and the code is not spent.
    connect: async (userId: string, { code, scope }: { readonly code: string; readonly scope: string }): Promise<ConnectResult> => {
      if (cipher === undefined) return "unavailable"
      const granted = scope.split(",").map((entry) => entry.trim())
      if (!STRAVA_SCOPES.every((required) => granted.includes(required))) return "scope_missing"
      const outcome = await strava.exchangeCode(code)
      logStravaOutcome(userId, "exchange_code", outcome)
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
    // What is revoked is the row the delete removed: a refresh that rotated it first leaves no live grant behind.
    disconnect: async (userId: string): Promise<"disconnected" | "unavailable"> => {
      if (cipher === undefined) return "unavailable"
      const removed = await connections.deleteByUserId(userId)
      if (removed === undefined) return "disconnected"
      logInfo("strava_disconnected", { user_id: userId })
      revokeLater(userId, () => cipher.open(removed.refreshToken, userId))
      return "disconnected"
    },

    // The UserDeletionHook of identity (D29): reads the connection before the User is deleted, and answers the revoke to run
    // in the background once the delete succeeded. The row cascades with the User. No connection, or Strava not configured,
    // answers a cleanup that calls nothing.
    prepareUserDeletion: async (userId: string): Promise<() => Promise<void>> => {
      if (cipher === undefined) return noCleanup
      const connection = await connections.findByUserId(userId)
      if (connection === undefined) return noCleanup
      return () => revoke(userId, () => cipher.open(connection.refreshToken, userId))
    },

    // Strava rejected this access token on a call (D17): the connection is over, unless a newer pair replaced it meanwhile.
    endConnection: async (userId: string, rejectedAccessToken: string): Promise<AccessTokenResult> => {
      if (cipher === undefined) return { kind: "unavailable" }
      const connection = await connections.findByUserId(userId)
      if (connection === undefined) return { kind: "not_connected" }
      const current = await cipher.open(connection.accessToken, userId)
      if (current !== undefined && current !== rejectedAccessToken) return { kind: "unavailable" }
      return end(userId, connection.refreshToken)
    },

    // A valid access token for the User, refreshed when it ends within 5 minutes and the rotated pair stored (D27).
    // The pair is stored only while the row still holds the refresh token that was read: a disconnect or a User deletion
    // during the call leaves no row behind. A refresh Strava refuses may only mean a concurrent request rotated it first:
    // the row is read once more, and only a refusal against an unchanged row ends the connection.
    accessToken: async (userId: string): Promise<AccessTokenResult> => {
      if (cipher === undefined) return { kind: "unavailable" }
      const connection = await connections.findByUserId(userId)
      if (connection === undefined) return { kind: "not_connected" }
      if (connection.expiresAt.getTime() - now().getTime() >= RefreshMarginMs) {
        const accessToken = await cipher.open(connection.accessToken, userId)
        return accessToken === undefined ? end(userId, connection.refreshToken) : { kind: "ok", accessToken }
      }
      const refreshToken = await cipher.open(connection.refreshToken, userId)
      if (refreshToken === undefined) return end(userId, connection.refreshToken)
      const outcome = await strava.refresh(refreshToken)
      logStravaOutcome(userId, "refresh", outcome)
      if (outcome.kind === "unavailable") return { kind: "unavailable" }
      if (outcome.kind === "ok") {
        const stored = await connections.replaceTokens({
          userId,
          previousRefreshToken: connection.refreshToken,
          accessToken: await cipher.seal(outcome.data.accessToken, userId),
          refreshToken: await cipher.seal(outcome.data.refreshToken, userId),
          expiresAt: outcome.data.expiresAt,
          now: now(),
        })
        if (stored) return { kind: "ok", accessToken: outcome.data.accessToken }
      }
      const latest = await connections.findByUserId(userId)
      if (latest === undefined) {
        // Disconnected during the refresh: the rotated grant was never stored, so it is revoked here (super-review-36).
        if (outcome.kind === "ok") revokeLater(userId, async () => outcome.data.refreshToken)
        return { kind: "not_connected" }
      }
      if (latest.refreshToken === connection.refreshToken) return end(userId, connection.refreshToken)
      return usable(userId, latest)
    },
  }
}

export type ConnectionService = ReturnType<typeof createConnectionService>
