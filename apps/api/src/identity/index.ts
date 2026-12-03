import type { OpenAPIHono } from "@hono/zod-openapi"

import { createAuthController } from "./controllers/auth-controller"
import { createSessionMiddleware, type SessionEnv } from "./controllers/session-middleware"
import { createUserController } from "./controllers/user-controller"
import type { Mailer } from "../shared/mailer"
import type { EmailVerificationRepository } from "./repositories/email-verification-repository"
import type { SessionRepository } from "./repositories/session-repository"
import type { UserRepository } from "./repositories/user-repository"
import { logInRoute, logOutRoute, resendVerificationRoute, signUpRoute, verifyRoute } from "./routes/auth-routes"
import { meRoute } from "./routes/user-routes"
import { createSessionService } from "./services/session-service"
import { createVerificationService } from "./services/verification-service"
import { createUserService } from "./services/user-service"

export interface IdentityDependencies {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly emailVerificationRepository: EmailVerificationRepository
  readonly mailer: Mailer
  readonly now: () => Date
  readonly cookieSecure: boolean
}

// Wires repositories -> services -> controllers -> routes for the identity context.
export const registerIdentity = (
  app: OpenAPIHono<SessionEnv>,
  { userRepository, sessionRepository, emailVerificationRepository, mailer, now, cookieSecure }: IdentityDependencies,
) => {
  const verification = createVerificationService({
    users: userRepository,
    verifications: emailVerificationRepository,
    mailer,
    now,
  })
  const sessionService = createSessionService({
    users: userRepository,
    sessions: sessionRepository,
    verification,
    now,
  })
  const userService = createUserService({ users: userRepository, verification, now })
  const authController = createAuthController({ userService, sessionService, verification, cookieSecure })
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
  app.openapi(verifyRoute, authController.verify)
  app.openapi(resendVerificationRoute, authController.resendVerification)
  app.openapi(logOutRoute, authController.logOut)
  app.openapi(meRoute, userController.me)
}
