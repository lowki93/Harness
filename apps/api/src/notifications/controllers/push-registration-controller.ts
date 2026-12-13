import type { RouteHandler } from "@hono/zod-openapi"

import type { SessionEnv } from "../../identity/controllers/session-middleware"
import type { registerPushRoute, unregisterPushRoute } from "../routes/push-registration-routes"
import type { PushRegistrationService } from "../services/push-registration-service"

export const createPushRegistrationController = (pushRegistrationService: PushRegistrationService) => {
  const register: RouteHandler<typeof registerPushRoute, SessionEnv> = async (context) => {
    const stored = await pushRegistrationService.register(context.get("session"), context.req.valid("json").token)
    // The session ended while the request ran: it is no longer a valid session.
    if (!stored) return context.json({ code: "unauthenticated" as const }, 401)
    return context.body(null, 204)
  }

  const unregister: RouteHandler<typeof unregisterPushRoute, SessionEnv> = async (context) => {
    await pushRegistrationService.unregister(context.get("session").sessionId)
    return context.body(null, 204)
  }

  return { register, unregister }
}
