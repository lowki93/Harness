import type { RouteHandler } from "@hono/zod-openapi"

import type { listSessionsRoute } from "../routes/session-routes"
import type { SessionService } from "../services/session-service"
import type { SessionEnv } from "./session-middleware"

export const createSessionController = (sessionService: SessionService) => {
  const list: RouteHandler<typeof listSessionsRoute, SessionEnv> = async (context) => {
    const sessions = await sessionService.list(context.get("session"))
    return context.json(
      {
        sessions: sessions.map((session) => ({
          ...session,
          signedInAt: session.signedInAt.toISOString(),
          lastActiveAt: session.lastActiveAt.toISOString(),
        })),
      },
      200,
    )
  }

  return { list }
}
