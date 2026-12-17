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
  responses: {
    200: {
      description:
        "Whether the caller can use Strava: unavailable when the server has no Strava app, disconnected with the authorize URL (no state), or connected",
      content: { "application/json": { schema: StravaStatusResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})
