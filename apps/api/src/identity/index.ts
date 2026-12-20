import type { OpenAPIHono } from "@hono/zod-openapi"

import { createAccountController } from "./controllers/account-controller"
import { createPasskeyController } from "./controllers/passkey-controller"
import { createAvatarController } from "./controllers/avatar-controller"
import { createAuthController } from "./controllers/auth-controller"
import { createSecondFactorController } from "./controllers/second-factor-controller"
import { createSessionMiddleware, type SessionEnv } from "./controllers/session-middleware"
import { createSessionController } from "./controllers/session-controller"
import { createUserController } from "./controllers/user-controller"
import type { AvatarStorage } from "../shared/avatar-storage"
import type { ClientAddress } from "../shared/client-address"
import type { Mailer } from "../shared/mailer"
import type { PasskeyVerifier } from "../shared/passkey-verifier"
import type { Notifier } from "../shared/notifier"
import type { ProfileEvents } from "../shared/profile-events"
import type { Background } from "../shared/request-pool"
import type { UserDeletionHook } from "../shared/user-deletion-hook"
import type { EmailChangeRepository } from "./repositories/email-change-repository"
import type { EmailVerificationRepository } from "./repositories/email-verification-repository"
import type { PasskeyRegistrationRepository } from "./repositories/passkey-registration-repository"
import type { PasskeyRepository } from "./repositories/passkey-repository"
import type { PasswordResetRepository } from "./repositories/password-reset-repository"
import type { SecondFactorRepository } from "./repositories/second-factor-repository"
import type { SessionRepository } from "./repositories/session-repository"
import type { UserRepository } from "./repositories/user-repository"
import {
  changeEmailRoute,
  changePasswordRoute,
  confirmEmailChangeRoute,
  deleteUserRoute,
  resendEmailChangeRoute,
} from "./routes/account-routes"
import {
  confirmPasswordResetRoute,
  logInRoute,
  logOutRoute,
  passwordResetRoute,
  resendVerificationRoute,
  signUpRoute,
  verifyRoute,
} from "./routes/auth-routes"
import {
  addPasskeyRoute,
  listPasskeysRoute,
  passkeyRegistrationOptionsRoute,
  removePasskeyRoute,
} from "./routes/passkey-routes"
import { confirmAvatarRoute, removeAvatarRoute, requestAvatarUploadRoute } from "./routes/avatar-routes"
import {
  secondFactorEmailCodeRoute,
  secondFactorEmailCodeVerifyRoute,
  secondFactorHandoffRoute,
  secondFactorPasskeyOptionsRoute,
  secondFactorPasskeyRoute,
} from "./routes/second-factor-routes"
import { listSessionsRoute, revokeOtherSessionsRoute, revokeSessionRoute } from "./routes/session-routes"
import { meRoute, profileEventsRoute, updateProfileRoute } from "./routes/user-routes"
import { createAccountService } from "./services/account-service"
import { createAvatarService } from "./services/avatar-service"
import { createPasskeyService } from "./services/passkey-service"
import { createPasswordCheck } from "./services/password-check"
import { createPasswordResetService } from "./services/password-reset-service"
import { createProfileService } from "./services/profile-service"
import { createSecondFactorService } from "./services/second-factor-service"
import { createSessionService } from "./services/session-service"
import { createVerificationSendThrottle } from "./services/throttle"
import { createVerificationService } from "./services/verification-service"
import { createUserService } from "./services/user-service"

export interface IdentityDependencies {
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly emailVerificationRepository: EmailVerificationRepository
  readonly emailChangeRepository: EmailChangeRepository
  readonly passwordResetRepository: PasswordResetRepository
  readonly passkeyRepository: PasskeyRepository
  readonly passkeyRegistrationRepository: PasskeyRegistrationRepository
  readonly secondFactorRepository: SecondFactorRepository
  readonly passkeyVerifier: PasskeyVerifier
  readonly mailer: Mailer
  readonly now: () => Date
  readonly appBaseUrl: string
  readonly cookieSecure: boolean
  readonly clientAddress: ClientAddress
  readonly avatarStorage?: AvatarStorage
  readonly background?: Background
  readonly profileEvents: ProfileEvents
  readonly notifier: Notifier
  readonly userDeletionHook?: UserDeletionHook
}

// Wires repositories -> services -> controllers -> routes for the identity context.
export const registerIdentity = (
  app: OpenAPIHono<SessionEnv>,
  {
    userRepository,
    sessionRepository,
    emailVerificationRepository,
    emailChangeRepository,
    passwordResetRepository,
    passkeyRepository,
    passkeyRegistrationRepository,
    secondFactorRepository,
    passkeyVerifier,
    mailer,
    now,
    appBaseUrl,
    cookieSecure,
    clientAddress,
    avatarStorage,
    background,
    profileEvents,
    notifier,
    userDeletionHook,
  }: IdentityDependencies,
) => {
  // One send cap per address, shared by sign-up verification and the email change (D23).
  const sendThrottle = createVerificationSendThrottle(now)
  const verification = createVerificationService({
    users: userRepository,
    verifications: emailVerificationRepository,
    mailer,
    now,
    appBaseUrl,
    sendThrottle,
  })
  const sessionService = createSessionService({
    users: userRepository,
    sessions: sessionRepository,
    verification,
    passkeys: passkeyRepository,
    secondFactorSteps: secondFactorRepository,
    now,
    profileEvents,
    notifier,
  })
  const userService = createUserService({ users: userRepository, verification, now })
  const passwordReset = createPasswordResetService({
    users: userRepository,
    passkeys: passkeyRepository,
    resets: passwordResetRepository,
    sessionService,
    verification,
    mailer,
    now,
    appBaseUrl,
    profileEvents,
    notifier,
  })
  const authController = createAuthController({ userService, sessionService, verification, passwordReset, cookieSecure, clientAddress })
  const profileService = createProfileService({
    users: userRepository,
    profileEvents,
    ...(avatarStorage === undefined ? {} : { avatarStorage }),
  })
  const userController = createUserController({ userService, sessionService, profileService, avatarStorage, profileEvents })
  const avatarService = createAvatarService({
    users: userRepository,
    now,
    profileEvents,
    ...(avatarStorage === undefined ? {} : { avatarStorage }),
    ...(background === undefined ? {} : { background }),
  })
  const avatarController = createAvatarController({ avatarService, avatarStorage })
  const sessionController = createSessionController(sessionService, cookieSecure)
  // One current-password throttle for change email, change password, delete and the passkey flows (D11).
  const passwordCheck = createPasswordCheck({ users: userRepository, now })
  const accountService = createAccountService({
    users: userRepository,
    sessions: sessionRepository,
    emailChanges: emailChangeRepository,
    passwordCheck,
    mailer,
    now,
    appBaseUrl,
    sendThrottle,
    profileEvents,
    ...(userDeletionHook === undefined ? {} : { userDeletionHook }),
    ...(avatarStorage === undefined ? {} : { avatarStorage }),
    ...(background === undefined ? {} : { background }),
  })
  const accountController = createAccountController({ accountService, cookieSecure, avatarStorage })
  const passkeyService = createPasskeyService({
    passkeys: passkeyRepository,
    registrations: passkeyRegistrationRepository,
    verifier: passkeyVerifier,
    passwordCheck,
    mailer,
    now,
    appBaseUrl,
  })
  const passkeyController = createPasskeyController(passkeyService)
  const secondFactorService = createSecondFactorService({
    users: userRepository,
    passkeys: passkeyRepository,
    steps: secondFactorRepository,
    verifier: passkeyVerifier,
    sessionService,
    verification,
    mailer,
    notifier,
    now,
    appBaseUrl,
  })
  const secondFactorController = createSecondFactorController(secondFactorService, cookieSecure)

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
  // Each wildcard also covers its bare prefix (/v1/users/me, /v1/sessions, ...).
  app.use("/v1/users/me/*", requireSession)
  app.use("/v1/sessions/*", requireSession)
  app.use("/v1/passkeys/*", requireSession)
  app.use("/v1/events", requireSession)
  app.use("/v1/auth/log-out", requireSession)

  app.openapi(signUpRoute, authController.signUp)
  app.openapi(logInRoute, authController.logIn)
  app.openapi(verifyRoute, authController.verify)
  app.openapi(resendVerificationRoute, authController.resendVerification)
  app.openapi(logOutRoute, authController.logOut)
  app.openapi(passwordResetRoute, authController.requestPasswordReset)
  app.openapi(confirmPasswordResetRoute, authController.confirmPasswordReset)
  app.openapi(secondFactorPasskeyOptionsRoute, secondFactorController.passkeyOptions)
  app.openapi(secondFactorPasskeyRoute, secondFactorController.passkey)
  app.openapi(secondFactorEmailCodeRoute, secondFactorController.sendEmailCode)
  app.openapi(secondFactorEmailCodeVerifyRoute, secondFactorController.verifyEmailCode)
  app.openapi(secondFactorHandoffRoute, secondFactorController.handoff)
  app.openapi(meRoute, userController.me)
  app.openapi(updateProfileRoute, userController.updateProfile)
  app.openapi(profileEventsRoute, userController.events)
  app.openapi(requestAvatarUploadRoute, avatarController.requestUpload)
  app.openapi(confirmAvatarRoute, avatarController.confirm)
  app.openapi(removeAvatarRoute, avatarController.remove)
  app.openapi(listSessionsRoute, sessionController.list)
  app.openapi(revokeSessionRoute, sessionController.revoke)
  app.openapi(revokeOtherSessionsRoute, sessionController.revokeOthers)
  app.openapi(changePasswordRoute, accountController.changePassword)
  app.openapi(deleteUserRoute, accountController.deleteUser)
  app.openapi(changeEmailRoute, accountController.changeEmail)
  app.openapi(confirmEmailChangeRoute, accountController.confirmEmailChange)
  app.openapi(resendEmailChangeRoute, accountController.resendEmailChange)
  app.openapi(listPasskeysRoute, passkeyController.list)
  app.openapi(passkeyRegistrationOptionsRoute, passkeyController.registrationOptions)
  app.openapi(addPasskeyRoute, passkeyController.add)
  app.openapi(removePasskeyRoute, passkeyController.remove)

  // Other contexts guard their own paths with it.
  return { requireSession }
}
