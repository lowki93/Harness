import type { RouteHandler } from "@hono/zod-openapi"

import type { listSessionsRoute, revokeOtherSessionsRoute, revokeSessionRoute } from "../routes/session-routes"
import type { SessionService } from "../services/session-service"
import { clearSessionCookie, type SessionEnv } from "./session-middleware"

export const createSessionController = (sessionService: SessionService, cookieSecure: boolean) => {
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

  const revoke: RouteHandler<typeof revokeSessionRoute, SessionEnv> = async (context) => {
    const session = context.get("session")
    const { id } = context.req.valid("param")
    await sessionService.revoke(session, id)
    // Ending the current session is a log out: the cookie goes too, as on POST /v1/auth/log-out.
    if (id === session.sessionId) clearSessionCookie(context, cookieSecure)
    return context.body(null, 204)
  }

  const revokeOthers: RouteHandler<typeof revokeOtherSessionsRoute, SessionEnv> = async (context) => {
    await sessionService.revokeOthers(context.get("session"))
    return context.body(null, 204)
  }

  return { list, revoke, revokeOthers }
}
