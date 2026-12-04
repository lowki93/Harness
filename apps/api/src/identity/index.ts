import type { OpenAPIHono } from "@hono/zod-openapi"

import { createAccountController } from "./controllers/account-controller"
import { createAuthController } from "./controllers/auth-controller"
import { createSessionMiddleware, type SessionEnv } from "./controllers/session-middleware"
import { createUserController } from "./controllers/user-controller"
import type { Mailer } from "../shared/mailer"
import type { EmailChangeRepository } from "./repositories/email-change-repository"
import type { EmailVerificationRepository } from "./repositories/email-verification-repository"
import type { SessionRepository } from "./repositories/session-repository"
import type { UserRepository } from "./repositories/user-repository"
import {
  changeEmailRoute,
  changePasswordRoute,
  confirmEmailChangeRoute,
  resendEmailChangeRoute,
} from "./routes/account-routes"
import { logInRoute, logOutRoute, resendVerificationRoute, signUpRoute, verifyRoute } from "./routes/auth-routes"
import { meRoute } from "./routes/user-routes"
import { createAccountService } from "./services/account-service"
import { createSessionService } from "./services/session-service"
import { createVerificationSendThrottle } from "./services/throttle"
import { createVerificationService } from "./services/verification-service"
import { createUserService } from "./services/user-service"

export interface IdentityDependencies {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly emailVerificationRepository: EmailVerificationRepository
  readonly emailChangeRepository: EmailChangeRepository
  readonly mailer: Mailer
  readonly now: () => Date
  readonly cookieSecure: boolean
}

// Wires repositories -> services -> controllers -> routes for the identity context.
export const registerIdentity = (
  app: OpenAPIHono<SessionEnv>,
  {
    userRepository,
    sessionRepository,
    emailVerificationRepository,
    emailChangeRepository,
    mailer,
    now,
    cookieSecure,
  }: IdentityDependencies,
) => {
  // One send cap per address, shared by sign-up verification and the email change (D23).
  const sendThrottle = createVerificationSendThrottle(now)
  const verification = createVerificationService({
    users: userRepository,
    verifications: emailVerificationRepository,
    mailer,
    now,
    sendThrottle,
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
  const accountService = createAccountService({
    users: userRepository,
    sessions: sessionRepository,
    emailChanges: emailChangeRepository,
    mailer,
    now,
    sendThrottle,
  })
  const accountController = createAccountController(accountService)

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
  // The wildcard also covers /v1/users/me itself.
  app.use("/v1/users/me/*", requireSession)
  app.use("/v1/auth/log-out", requireSession)

  app.openapi(signUpRoute, authController.signUp)
  app.openapi(logInRoute, authController.logIn)
  app.openapi(verifyRoute, authController.verify)
  app.openapi(resendVerificationRoute, authController.resendVerification)
  app.openapi(logOutRoute, authController.logOut)
  app.openapi(meRoute, userController.me)
  app.openapi(changePasswordRoute, accountController.changePassword)
  app.openapi(changeEmailRoute, accountController.changeEmail)
  app.openapi(confirmEmailChangeRoute, accountController.confirmEmailChange)
  app.openapi(resendEmailChangeRoute, accountController.resendEmailChange)
}
