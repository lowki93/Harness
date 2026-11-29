import type { RouteHandler } from "@hono/zod-openapi"

import type { meRoute } from "../routes/user-routes"
import type { UserService } from "../services/user-service"
import type { SessionEnv } from "./session-middleware"

export const createUserController = (userService: UserService) => {
  const me: RouteHandler<typeof meRoute, SessionEnv> = (context) =>
    context.json({ email: userService.currentUser(context.get("session")).email }, 200)

  return { me }
}
