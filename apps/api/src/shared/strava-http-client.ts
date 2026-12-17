import type { StravaActivity, StravaClient, StravaFailureReason, StravaOutcome } from "./strava-client"

export interface StravaHttpClientOptions {
  // Injected by tests; defaults to the runtime's fetch (Bun and Workers).
  readonly fetch?: typeof fetch
  readonly timeoutMs?: number
}

const TokenUrl = "https://www.strava.com/oauth/token"
const RevokeUrl = "https://www.strava.com/oauth/revoke"
const ApiUrl = "https://www.strava.com/api/v3"
const ListSize = 30
const DefaultTimeoutMs = 10_000
const TimeoutCodes = new Set(["ECONNABORTED", "ETIMEDOUT"])

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const reasonFromError = (error: unknown): StravaFailureReason => {
  const record = isRecord(error) ? error : {}
  const name = typeof record["name"] === "string" ? record["name"] : undefined
  const code = typeof record["code"] === "string" ? record["code"] : undefined
  return name === "TimeoutError" || name === "AbortError" || (code !== undefined && TimeoutCodes.has(code)) ? "timeout" : "unreachable"
}

const readActivity = (body: unknown): StravaActivity | undefined => {
  if (!isRecord(body)) return undefined
  const { id, name, start_date: startDate, distance, elapsed_time: elapsedTime, private: isPrivate } = body
  const sportType = typeof body["sport_type"] === "string" ? body["sport_type"] : body["type"]
  if (typeof id !== "number" && typeof id !== "string") return undefined
  if (typeof name !== "string" || typeof sportType !== "string" || typeof startDate !== "string") return undefined
  if (typeof distance !== "number" || typeof elapsedTime !== "number" || typeof isPrivate !== "boolean") return undefined
  return { id: String(id), name, sportType, startDate, distance, elapsedTime, private: isPrivate }
}

// Strava over fetch (D25, D34), like the FCM sender: no SDK, every call resolves to an outcome and never throws.
export const createStravaHttpClient = (
  config: { readonly clientId: string; readonly clientSecret: string },
  options: StravaHttpClientOptions = {},
): StravaClient => {
  const timeoutMs = options.timeoutMs ?? DefaultTimeoutMs
  const doFetch = (url: string, init: RequestInit) => (options.fetch ?? globalThis.fetch)(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })

  // Nothing is logged here: the service knows the User and logs the outcome, so tokens, codes and the secret stay out of the log.
  const unavailable = (reason: StravaFailureReason, status: string): StravaOutcome<never> => ({ kind: "unavailable", reason, status })

  const send = async <Data>(
    url: string,
    init: RequestInit,
    read: (body: unknown) => Data | undefined,
  ): Promise<StravaOutcome<Data>> => {
    try {
      const response = await doFetch(url, { method: "POST", ...init })
      if (response.status === 401) return { kind: "unauthorized" }
      if (response.status === 429) return unavailable("rate_limited", "429")
      if (response.status >= 500) return unavailable("server_error", String(response.status))
      if (!response.ok) return { kind: "rejected" }
      const data = read(parseJson(await response.text().catch(() => "")))
      return data === undefined ? unavailable("malformed", String(response.status)) : { kind: "ok", data }
    } catch (error) {
      return unavailable(reasonFromError(error), "none")
    }
  }

  const form = (fields: Record<string, string>) => ({
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  })
  const credentials = { client_id: config.clientId, client_secret: config.clientSecret }

  const readTokens = (body: unknown) => {
    if (!isRecord(body)) return undefined
    const { access_token: accessToken, refresh_token: refreshToken, expires_at: expiresAt } = body
    if (typeof accessToken !== "string" || typeof refreshToken !== "string" || typeof expiresAt !== "number") return undefined
    return { accessToken, refreshToken, expiresAt: new Date(expiresAt * 1000) }
  }

  return {
    exchangeCode: (code) =>
      send(TokenUrl, form({ ...credentials, code, grant_type: "authorization_code" }), (body) => {
        const tokens = readTokens(body)
        const athlete = isRecord(body) ? body["athlete"] : undefined
        const id = isRecord(athlete) ? athlete["id"] : undefined
        if (tokens === undefined || (typeof id !== "number" && typeof id !== "string")) return undefined
        return { ...tokens, athleteId: String(id) }
      }),
    refresh: (refreshToken) =>
      send(TokenUrl, form({ ...credentials, refresh_token: refreshToken, grant_type: "refresh_token" }), readTokens),
    listActivities: (accessToken) =>
      send(
        `${ApiUrl}/athlete/activities?per_page=${ListSize}`,
        { method: "GET", headers: { Authorization: `Bearer ${accessToken}` } },
        (body) => {
          if (!Array.isArray(body)) return undefined
          const activities = body.map(readActivity)
          return activities.every((activity) => activity !== undefined) ? activities : undefined
        },
      ),
    createActivity: (accessToken, activity) => {
      const { headers, body } = form({
        name: activity.name,
        sport_type: activity.sportType,
        start_date_local: activity.startDateLocal,
        elapsed_time: String(activity.elapsedTime),
        ...(activity.distance === undefined ? {} : { distance: String(activity.distance) }),
        ...(activity.description === undefined ? {} : { description: activity.description }),
      })
      return send(`${ApiUrl}/activities`, { headers: { ...headers, Authorization: `Bearer ${accessToken}` }, body }, readActivity)
    },
    revoke: (refreshToken) => {
      const { headers, body } = form({ token: refreshToken, token_type_hint: "refresh_token" })
      return send(RevokeUrl,
        { headers: { ...headers, Authorization: `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}` }, body },
        () => null,
      )
    },
  }
}
