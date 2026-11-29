import type { OpenAPIHono } from "@hono/zod-openapi"

import { createAuthController } from "./controllers/auth-controller"
import { createSessionMiddleware, type SessionEnv } from "./controllers/session-middleware"
import { createUserController } from "./controllers/user-controller"
import type { SessionRepository } from "./repositories/session-repository"
import type { UserRepository } from "./repositories/user-repository"
import { logInRoute, logOutRoute, signUpRoute } from "./routes/auth-routes"
import { meRoute } from "./routes/user-routes"
import { createSessionService } from "./services/session-service"
import { createUserService } from "./services/user-service"

export interface IdentityDependencies {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly now: () => Date
  readonly cookieSecure: boolean
}

// Wires repositories -> services -> controllers -> routes for the identity context.
export const registerIdentity = (
  app: OpenAPIHono<SessionEnv>,
  { userRepository, sessionRepository, now, cookieSecure }: IdentityDependencies,
) => {
  const sessionService = createSessionService({ users: userRepository, sessions: sessionRepository, now })
  const userService = createUserService({ users: userRepository, sessionService, now })
  const authController = createAuthController({ userService, sessionService, cookieSecure })
  const userController = createUserController(userService)

  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
  })
  app.openAPIRegistry.registerComponent("securitySchemes", "cookieAuth", {
    type: "apiKey",
    in: "cookie",
    name: "harness_session",
  })

  const requireSession = createSessionMiddleware(sessionService, cookieSecure)
  app.use("/v1/users/me", requireSession)
  app.use("/v1/auth/log-out", requireSession)

  app.openapi(signUpRoute, authController.signUp)
  app.openapi(logInRoute, authController.logIn)
  app.openapi(logOutRoute, authController.logOut)
  app.openapi(meRoute, userController.me)
}
