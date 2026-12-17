import { createRoute, z } from "@hono/zod-openapi"

import { sessionSecurity } from "../../identity/routes/auth-routes"
import { errorContent } from "../../shared/errors"
import { StravaTag } from "../../shared/openapi-tags"

export const StravaStatusResponse = z
  .discriminatedUnion("status", [
    z.object({ status: z.literal("unavailable") }),
    z.object({ status: z.literal("disconnected"), authorizeUrl: z.url() }),
    z.object({ status: z.literal("connected") }),
  ])
  .openapi("StravaStatus")

export const getStravaStatusRoute = createRoute({
  method: "get",
  tags: [StravaTag],
  path: "/v1/strava",
  security: sessionSecurity,
  request: {
    query: z.object({
      client: z.enum(["mobile"]).optional().openapi({ description: "mobile asks for Strava's mobile authorization URL, returning to harness://{host}/strava" }),
    }),
  },
  responses: {
    200: {
      description:
        "Whether the caller can use Strava: unavailable when the server has no Strava app, disconnected with the authorize URL (no state), or connected",
      content: { "application/json": { schema: StravaStatusResponse } },
    },
    400: errorContent("The client value is unknown (invalid_input)"),
    401: errorContent("There is no valid session"),
  },
})

export const StravaConnectionRequest = z
  .object({
    // The authorization code and granted scopes Strava appended to the redirect (D26, D28).
    code: z.string().min(1).max(255),
    scope: z.string().max(255),
  })
  .openapi("StravaConnectionRequest")

export const connectStravaRoute = createRoute({
  method: "post",
  tags: [StravaTag],
  path: "/v1/strava/connection",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: StravaConnectionRequest } } } },
  responses: {
    204: { description: "The code was exchanged and the connection stored; the User is connected" },
    400: errorContent("The body is invalid or Strava refused the code (invalid_input), or a required permission was not granted (strava_scope_missing)"),
    401: errorContent("There is no valid session"),
    503: errorContent("Strava is not configured, did not answer or is over quota (strava_unavailable)"),
  },
})

export const disconnectStravaRoute = createRoute({
  method: "delete",
  tags: [StravaTag],
  path: "/v1/strava/connection",
  security: sessionSecurity,
  responses: {
    204: { description: "The connection is forgotten (also when there was none); revoking on Strava is best-effort" },
    401: errorContent("There is no valid session"),
    503: errorContent("Strava is not configured (strava_unavailable)"),
  },
})
