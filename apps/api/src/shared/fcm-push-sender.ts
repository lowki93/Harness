import type { FcmConfig } from "./config"
import { logError } from "./log"
import type { PushData, PushFailureReason, PushResult, PushSender } from "./push-sender"

export interface FcmPushSenderOptions {
  // Injected by tests; defaults to the runtime's fetch (Bun and Workers).
  readonly fetch?: typeof fetch
  readonly now?: () => Date
  readonly timeoutMs?: number
}

const TokenUrl = "https://oauth2.googleapis.com/token"
const Scope = "https://www.googleapis.com/auth/firebase.messaging"
const DefaultTimeoutMs = 10_000
const JwtLifetimeSeconds = 3600
// A cached access token is dropped this long before Google would refuse it.
const RefreshMarginMs = 60_000
const TimeoutCodes = new Set(["ECONNABORTED", "ETIMEDOUT"])

interface Failure {
  readonly reason: PushFailureReason
  readonly status: string
}

type Outcome<Value> = { readonly value: Value } | { readonly failure: Failure }

interface AccessToken {
  readonly value: string
  readonly expiresAt: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const base64Url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url")

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// Secrets stores often keep the PEM on one line with the two characters backslash n for each line break.
const derFromPem = (pem: string) => {
  const body = pem
    .replaceAll("\\n", "\n")
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "")
  return Uint8Array.from(atob(body), (character) => character.charCodeAt(0))
}

const failureFromError = (error: unknown): Failure => {
  const record = isRecord(error) ? error : {}
  const name = typeof record["name"] === "string" ? record["name"] : undefined
  const code = typeof record["code"] === "string" ? record["code"] : undefined
  const isTimeout = name === "TimeoutError" || name === "AbortError" || (code !== undefined && TimeoutCodes.has(code))
  return { reason: isTimeout ? "timeout" : "unreachable", status: "none" }
}

// 4xx other than 429 is a rejection; 429 and 5xx are retryable, so unreachable.
const failureFromStatus = (status: number): Failure => ({
  reason: status >= 400 && status < 429 ? "rejected" : "unreachable",
  status: String(status),
})

const errorOf = (body: unknown): Record<string, unknown> => (isRecord(body) && isRecord(body["error"]) ? body["error"] : {})

const detailsOf = (body: unknown): readonly Record<string, unknown>[] => {
  const details = errorOf(body)["details"]
  return Array.isArray(details) ? details.filter(isRecord) : []
}

// FCM answers 404 UNREGISTERED for a token that was uninstalled or expired, and 400 INVALID_ARGUMENT naming
// `message.token` for one that is not a token. A bare 404 (a wrong project id) is not proof the token is dead.
const isDeadToken = (status: number, body: unknown) => {
  const details = detailsOf(body)
  if (status === 404) return details.some((detail) => detail["errorCode"] === "UNREGISTERED")
  if (status !== 400 || errorOf(body)["status"] !== "INVALID_ARGUMENT") return false
  return details.some((detail) => {
    const violations = detail["fieldViolations"]
    return Array.isArray(violations) && violations.some((violation) => isRecord(violation) && violation["field"] === "message.token")
  })
}

// FCM HTTP v1 over fetch and WebCrypto (D35, ADR-0034): no SDK. The access token is cached per sender, so per isolate
// on Workers; only the resolved value is shared, never an in-flight promise, because Workers tie I/O to its request.
export const createFcmPushSender = (config: FcmConfig, options: FcmPushSenderOptions = {}): PushSender => {
  const timeoutMs = options.timeoutMs ?? DefaultTimeoutMs
  const now = options.now ?? (() => new Date())
  const doFetch = (url: string, init: RequestInit) => (options.fetch ?? globalThis.fetch)(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  let cached: AccessToken | undefined

  const signAssertion = async (issuedAt: number) => {
    const key = await crypto.subtle.importKey(
      "pkcs8",
      derFromPem(config.privateKey),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    )
    const encode = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)))
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
      iss: config.clientEmail,
      scope: Scope,
      aud: TokenUrl,
      iat: issuedAt,
      exp: issuedAt + JwtLifetimeSeconds,
    })}`
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned))
    return `${unsigned}.${base64Url(signature)}`
  }

  const requestAccessToken = async (): Promise<Outcome<AccessToken>> => {
    try {
      const issuedAt = Math.floor(now().getTime() / 1000)
      const assertion = await signAssertion(issuedAt).catch(() => undefined)
      // An unreadable key never reaches the network: it is a rejection of our own configuration.
      if (assertion === undefined) return { failure: { reason: "rejected", status: "none" } }
      const response = await doFetch(TokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
      })
      if (!response.ok) return { failure: failureFromStatus(response.status) }
      const body = parseJson(await response.text().catch(() => ""))
      const value = isRecord(body) ? body["access_token"] : undefined
      const expiresIn = isRecord(body) ? body["expires_in"] : undefined
      if (typeof value !== "string" || typeof expiresIn !== "number") return { failure: { reason: "rejected", status: "none" } }
      return { value: { value, expiresAt: now().getTime() + expiresIn * 1000 - RefreshMarginMs } }
    } catch (error) {
      return { failure: failureFromError(error) }
    }
  }

  const accessToken = async (): Promise<Outcome<string>> => {
    if (cached !== undefined && now().getTime() < cached.expiresAt) return { value: cached.value }
    const outcome = await requestAccessToken()
    if ("failure" in outcome) {
      // The reason and status only: a fresh error keeps request data out of the log.
      logError("push_auth_failed", new Error(outcome.failure.reason), { reason: outcome.failure.reason, status: outcome.failure.status })
      return outcome
    }
    cached = outcome.value
    return { value: outcome.value.value }
  }

  const messageFor = (token: string, data: PushData) => ({
    message: {
      token,
      // FCM data values are strings: an absent label is left out.
      data: {
        notificationId: data.notificationId,
        type: data.type,
        ...(data.deviceLabel === null ? {} : { deviceLabel: data.deviceLabel }),
        ...(data.actorDeviceLabel === null ? {} : { actorDeviceLabel: data.actorDeviceLabel }),
      },
      android: { priority: "HIGH" },
    },
  })

  return {
    enabled: true,
    send: async ({ token, data }): Promise<PushResult> => {
      const access = await accessToken()
      if ("failure" in access) return { ok: false, reason: access.failure.reason }
      try {
        const response = await doFetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`, {
          method: "POST",
          headers: { Authorization: `Bearer ${access.value}`, "Content-Type": "application/json" },
          body: JSON.stringify(messageFor(token, data)),
        })
        if (response.ok) return { ok: true }
        // Google no longer accepts the access token: sign in again on the next send.
        if (response.status === 401) cached = undefined
        const body = parseJson(await response.text().catch(() => ""))
        if (isDeadToken(response.status, body)) return { ok: false, reason: "unregistered" }
        return { ok: false, reason: failureFromStatus(response.status).reason, status: String(response.status) }
      } catch (error) {
        return { ok: false, reason: failureFromError(error).reason }
      }
    },
  }
}
