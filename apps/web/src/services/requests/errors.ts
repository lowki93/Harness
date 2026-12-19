import type { components } from "@harness/web-client"

export type ErrorCode = components["schemas"]["ErrorResponse"]["code"]

// One entry per contract code: a code added to the contract fails typecheck until it is listed here.
const knownErrorCodes = {
  invalid_input: true,
  unauthenticated: true,
  session_expired: true,
  email_taken: true,
  too_many_attempts: true,
  incorrect_code: true,
  code_expired: true,
  incorrect_password: true,
  email_unchanged: true,
  username_taken: true,
  avatar_not_uploaded: true,
  storage_unavailable: true,
  strava_not_connected: true,
  strava_connection_ended: true,
  strava_scope_missing: true,
  strava_unavailable: true,
  passkey_rejected: true,
  passkey_limit_reached: true,
  internal_error: true,
} satisfies Record<ErrorCode, true>

const isErrorCode = (value: unknown): value is ErrorCode => typeof value === "string" && Object.hasOwn(knownErrorCodes, value)

// Reads `code` from an error body; anything else (no body, text, unknown code) is undefined.
const decodeErrorCode = (body: unknown) => {
  if (typeof body !== "object" || body === null || !("code" in body)) return undefined
  return isErrorCode(body.code) ? body.code : undefined
}

export class HttpError extends Error {
  override readonly name = "HttpError"

  constructor(
    readonly status: number,
    readonly code?: ErrorCode,
  ) {
    super(`Request failed with status ${status}`)
  }
}

export class TransportError extends Error {
  override readonly name = "TransportError"

  constructor(cause: unknown) {
    super("Request could not reach the API", { cause })
  }
}

export class DecodingError extends Error {
  override readonly name = "DecodingError"

  constructor(cause: unknown) {
    super("API response could not be decoded", { cause })
  }
}

interface ClientResult<TData> {
  readonly data?: TData | undefined
  readonly error?: unknown
  readonly response: Response
}

const settle = async <TData>(call: Promise<ClientResult<TData>>) => {
  const result = await call.catch((cause: unknown) => {
    throw cause instanceof SyntaxError ? new DecodingError(cause) : new TransportError(cause)
  })
  if (!result.response.ok) throw new HttpError(result.response.status, decodeErrorCode(result.error))
  return result
}

// Maps an openapi-fetch call to its data or to one typed error.
export const unwrap = async <TData>(call: Promise<ClientResult<TData>>) => {
  const result = await settle(call)
  if (result.data === undefined) throw new DecodingError(new Error("Empty response body"))
  return result.data
}

// Same mapping for calls whose success is 204 No Content: no body is expected, so none is decoded.
export const unwrapNoContent = async (call: Promise<ClientResult<unknown>>) => {
  await settle(call)
}

// For a call that answers a body on one success and 204 No Content on another: a 204 resolves to undefined.
export const unwrapOrNoContent = async <TData>(call: Promise<ClientResult<TData>>) => {
  const result = await settle(call)
  if (result.response.status === 204) return undefined
  if (result.data === undefined) throw new DecodingError(new Error("Empty response body"))
  return result.data
}
