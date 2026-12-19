import { z } from "@hono/zod-openapi"

export const ErrorCode = z.enum([
  "invalid_input",
  "unauthenticated",
  "session_expired",
  "email_taken",
  "too_many_attempts",
  "incorrect_code",
  "code_expired",
  "incorrect_password",
  "email_unchanged",
  "username_taken",
  "avatar_not_uploaded",
  "passkey_rejected",
  "passkey_limit_reached",
  "storage_unavailable",
  "strava_not_connected",
  "strava_connection_ended",
  "strava_scope_missing",
  "strava_unavailable",
  "internal_error",
])

export const ErrorResponse = z.object({ code: ErrorCode }).openapi("ErrorResponse")

export const errorContent = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorResponse } },
})
