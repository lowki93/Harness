import { swaggerUI } from "@hono/swagger-ui"
import { OpenAPIHono } from "@hono/zod-openapi"
import { basicAuth } from "hono/basic-auth"
import { HTTPException } from "hono/http-exception"

import { healthRoute } from "./health"
import { registerIdentity } from "./identity"
import type { SessionEnv } from "./identity/controllers/session-middleware"
import type { EmailChangeRepository } from "./identity/repositories/email-change-repository"
import type { EmailVerificationRepository } from "./identity/repositories/email-verification-repository"
import type { PasskeyRegistrationRepository } from "./identity/repositories/passkey-registration-repository"
import type { PasskeyRepository } from "./identity/repositories/passkey-repository"
import type { SecondFactorRepository } from "./identity/repositories/second-factor-repository"
import type { PasswordResetRepository } from "./identity/repositories/password-reset-repository"
import type { SessionRepository } from "./identity/repositories/session-repository"
import type { UserRepository } from "./identity/repositories/user-repository"
import { SESSION_LIFETIME_SECONDS } from "./identity/services/session-service"
import { NotificationsEvent, ProfileEvent } from "./identity/routes/user-routes"
import { createNotifications } from "./notifications"
import type { NotificationRepository } from "./notifications/repositories/notification-repository"
import type { NotificationSettingsRepository } from "./notifications/repositories/notification-settings-repository"
import type { PushRegistrationRepository } from "./notifications/repositories/push-registration-repository"
import type { AvatarStorage } from "./shared/avatar-storage"
import type { ClientAddress } from "./shared/client-address"
import type { StravaConfig } from "./shared/config"
import { logError } from "./shared/log"
import { createInProcessProfileEvents } from "./shared/in-process-profile-events"
import type { Mailer } from "./shared/mailer"
import type { PasskeyVerifier } from "./shared/passkey-verifier"
import type { ProfileEvents } from "./shared/profile-events"
import { disabledPushSender, type PushSender } from "./shared/push-sender"
import { openApiTags } from "./shared/openapi-tags"
import { createSimpleWebAuthnVerifier } from "./shared/simple-webauthn-verifier"
import type { Background } from "./shared/request-pool"
import { unavailableStravaClient, type StravaClient } from "./shared/strava-client"
import { createStrava } from "./strava"
import type { StravaConnectionRepository } from "./strava/repositories/strava-connection-repository"
import { registerWellKnown } from "./well-known"

// Who may read /docs and /openapi.json: everyone in development, the password holder on deployments, nobody without a password.
export type DocsAccess =
  | { readonly mode: "open" }
  | { readonly mode: "password"; readonly password: string }
  | { readonly mode: "off" }

export const DocsUsername = "harness"

export interface AppDependencies {
  readonly checkDatabase: () => Promise<void>
  readonly userRepository: UserRepository
  readonly sessionRepository: SessionRepository
  readonly emailVerificationRepository: EmailVerificationRepository
  readonly emailChangeRepository: EmailChangeRepository
  readonly passwordResetRepository: PasswordResetRepository
  readonly passkeyRepository: PasskeyRepository
  readonly passkeyRegistrationRepository: PasskeyRegistrationRepository
  readonly secondFactorRepository: SecondFactorRepository
  readonly notificationRepository: NotificationRepository
  readonly notificationSettingsRepository: NotificationSettingsRepository
  readonly pushRegistrationRepository: PushRegistrationRepository
  readonly stravaConnectionRepository: StravaConnectionRepository
  readonly mailer: Mailer
  readonly now: () => Date
  // Public web origin the code emails link to (D29).
  readonly appBaseUrl: string
  readonly cookieSecure: boolean
  readonly clientAddress: ClientAddress
  // The WebAuthn ceremonies (D24). Absent means the SimpleWebAuthn adapter.
  readonly passkeyVerifier?: PasskeyVerifier
  // Off unless the caller opens or guards the docs.
  readonly docsAccess?: DocsAccess
  // Absent means photo storage is unavailable (D30).
  readonly avatarStorage?: AvatarStorage
  // Absent means Strava is off: GET /v1/strava answers unavailable (AC2).
  readonly stravaConfig?: StravaConfig
  // The Strava HTTP port; absent answers every call unavailable, so nothing reaches the network by accident.
  readonly stravaClient?: StravaClient
  // Absent means push is off: no registration is read and nothing is sent (AC29).
  readonly pushSender?: PushSender
  // Runs best-effort work after the response; the Worker binds it to waitUntil. Absent runs it unawaited.
  readonly background?: Background
  // Fan-out of live profile events (D16). Absent means one in-process hub, as on Bun.
  readonly profileEvents?: ProfileEvents
}

export const openApiInfo = {
  openapi: "3.1.0",
  info: { title: "Harness API", version: "0.0.0" },
  tags: openApiTags,
} as const

export const createApp = ({
  checkDatabase,
  userRepository,
  sessionRepository,
  emailVerificationRepository,
  emailChangeRepository,
  passwordResetRepository,
  passkeyRepository,
  passkeyRegistrationRepository,
  secondFactorRepository,
  notificationRepository,
  notificationSettingsRepository,
  pushRegistrationRepository,
  stravaConnectionRepository,
  mailer,
  now,
  appBaseUrl,
  cookieSecure,
  clientAddress,
  passkeyVerifier = createSimpleWebAuthnVerifier(),
  stravaConfig = { mode: "disabled", missing: [] },
  stravaClient = unavailableStravaClient,
  docsAccess = { mode: "off" },
  avatarStorage,
  pushSender = disabledPushSender,
  background,
  profileEvents = createInProcessProfileEvents(),
}: AppDependencies) => {
  const app = new OpenAPIHono<SessionEnv>({
    // Validation failures answer with the uniform {code} body (D34).
    defaultHook: (result, context) => {
      if (!result.success) return context.json({ code: "invalid_input" as const }, 400)
      return undefined
    },
  })

  app.onError((error, context) => {
    // A body that is not JSON surfaces as a 400 or 415 HTTPException from the validator.
    if (error instanceof HTTPException && (error.status === 400 || error.status === 415)) {
      return context.json({ code: "invalid_input" as const }, 400)
    }
    // The docs password guard answers 401 with its WWW-Authenticate challenge.
    if (error instanceof HTTPException && error.status === 401) return error.getResponse()
    logError("unhandled_error", error)
    return context.json({ code: "internal_error" }, 500)
  })

  app.openapi(healthRoute, async (context) => {
    try {
      await checkDatabase()
      return context.json({ status: "ok" as const, database: "ok" as const }, 200)
    } catch (error) {
      logError("health_database_check_failed", error)
      return context.json({ status: "degraded" as const, database: "unreachable" as const }, 503)
    }
  })

  registerWellKnown(app)

  // The events route documents them by $ref inside a oneOf, which does not register them on its own.
  app.openAPIRegistry.register("ProfileEvent", ProfileEvent)
  app.openAPIRegistry.register("NotificationsEvent", NotificationsEvent)

  const notifications = createNotifications({
    notificationRepository,
    notificationSettingsRepository,
    pushRegistrationRepository,
    pushSender,
    mailer,
    profileEvents,
    appBaseUrl,
    now,
    sessionLifetimeMs: SESSION_LIFETIME_SECONDS * 1000,
    ...(background === undefined ? {} : { background }),
  })

  // Built before identity, like the notifications: identity receives only its deletion hook (D29).
  const strava = createStrava({
    config: stravaConfig,
    connectionRepository: stravaConnectionRepository,
    appBaseUrl,
    strava: stravaClient,
    now,
    ...(background === undefined ? {} : { background }),
  })

  const { requireSession } = registerIdentity(app, {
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
    profileEvents,
    notifier: notifications.notifier,
    userDeletionHook: strava.userDeletionHook,
    ...(avatarStorage === undefined ? {} : { avatarStorage }),
    ...(background === undefined ? {} : { background }),
  })
  // After identity: its session middleware must already guard /v1/users/me/*.
  notifications.register(app)
  strava.register(app, requireSession)

  if (docsAccess.mode !== "off") {
    if (docsAccess.mode === "password") {
      const guard = basicAuth({ username: DocsUsername, password: docsAccess.password })
      app.use("/docs", guard)
      app.use("/openapi.json", guard)
    }
    app.doc31("/openapi.json", openApiInfo)
    // Relative so /docs works locally and /api/docs on the Worker (AC18).
    app.get("/docs", swaggerUI({ url: "./openapi.json" }))
  }

  return app
}
