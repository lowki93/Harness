import { createApp } from "./app"
import { createEmailChangeDatabase } from "./identity/database/email-change-database"
import { createEmailVerificationDatabase } from "./identity/database/email-verification-database"
import { createPasskeyDatabase } from "./identity/database/passkey-database"
import { createPasskeyRegistrationDatabase } from "./identity/database/passkey-registration-database"
import { createSecondFactorDatabase } from "./identity/database/second-factor-database"
import { createPasswordResetDatabase } from "./identity/database/password-reset-database"
import { createSessionDatabase } from "./identity/database/session-database"
import { createUserDatabase } from "./identity/database/user-database"
import { createNotificationDatabase } from "./notifications/database/notification-database"
import { createNotificationSettingsDatabase } from "./notifications/database/notification-settings-database"
import { createPushRegistrationDatabase } from "./notifications/database/push-registration-database"
import type { ClientAddress } from "./shared/client-address"
import { parseAppBaseUrl, parseAvatarStorageConfig, parseConfig, parseDocsAccess, parseMailerConfig, parsePushConfig, parseStravaConfig } from "./shared/config"
import { createConsoleMailer } from "./shared/console-mailer"
import { createR2AvatarStorage } from "./shared/r2-avatar-storage"
import { createCheckDatabase, createDatabase, createPool, type DelegatePool } from "./shared/database"
import { createFcmPushSender } from "./shared/fcm-push-sender"
import { configureLog, logInfo } from "./shared/log"
import type { Mailer } from "./shared/mailer"
import { createMailjetMailer } from "./shared/mailjet-mailer"
import { createStravaHttpClient } from "./shared/strava-http-client"
import { createStravaConnectionDatabase } from "./strava/database/strava-connection-database"
import type { ProfileEvents } from "./shared/profile-events"
import { disabledPushSender } from "./shared/push-sender"
import type { Background } from "./shared/request-pool"

// Wiring shared by the Bun entry and the Worker (both build it once; the Worker once per isolate): env record -> config, log, pool, app.
export const createRuntime = (
  env: Record<string, string | undefined>,
  clientAddress: ClientAddress,
  options: {
    // The Worker passes a per-request delegate (D12) so the app itself can live as long as the isolate.
    readonly poolFor?: (databaseUrl: string) => DelegatePool
    // The Worker wraps the mailer so each send is kept alive past the response with waitUntil.
    readonly decorateMailer?: (mailer: Mailer) => Mailer
    // The Worker passes a runner bound to the request's waitUntil, for work that outlives the response (photo purges).
    readonly background?: Background
    // The Worker passes the Durable Object adapter; without it the app uses the in-process hub.
    readonly profileEvents?: ProfileEvents
  } = {},
) => {
  const { poolFor = createPool, decorateMailer = (mailer: Mailer) => mailer, background, profileEvents } = options
  const config = parseConfig(env)
  // Validates the mail settings up front: console mode needs none, Mailjet mode fails fast.
  const mailerConfig = parseMailerConfig(env)
  const docsAccess = parseDocsAccess(env)
  // Photo storage: outside development a missing R2 variable fails fast here; in development none means unavailable (D30).
  const avatarConfig = parseAvatarStorageConfig(env)
  const avatarStorage = avatarConfig.mode === "r2" ? createR2AvatarStorage(avatarConfig.r2) : undefined
  // The public web origin of the code links: outside development a missing value fails fast here (D29).
  const appBaseUrl = parseAppBaseUrl(env)
  const mailer = decorateMailer(
    mailerConfig.mode === "console" ? createConsoleMailer() : createMailjetMailer(mailerConfig.mailjet),
  )
  configureLog({ serviceRevision: config.serviceRevision, environment: config.environment })
  // Push (D35, AC29): all three FCM secrets select the FCM sender, any missing one disables push; never a startup failure.
  const pushConfig = parsePushConfig(env)
  if (pushConfig.mode === "disabled") logInfo("push_disabled", { missing: pushConfig.missing.join(",") })
  const pushSender = pushConfig.mode === "fcm" ? createFcmPushSender(pushConfig.fcm) : disabledPushSender
  // Strava (D9, D29): all three variables enable it, any missing or malformed one disables it; never a startup failure.
  const stravaConfig = parseStravaConfig(env)
  if (stravaConfig.mode === "disabled") logInfo("strava_disabled", { missing: stravaConfig.missing.join(",") })
  const pool = poolFor(config.databaseUrl)
  const database = createDatabase(pool)

  const app = createApp({
    checkDatabase: createCheckDatabase(pool),
    userRepository: createUserDatabase(database),
    sessionRepository: createSessionDatabase(database),
    emailVerificationRepository: createEmailVerificationDatabase(database),
    emailChangeRepository: createEmailChangeDatabase(database),
    passwordResetRepository: createPasswordResetDatabase(database),
    passkeyRepository: createPasskeyDatabase(database),
    passkeyRegistrationRepository: createPasskeyRegistrationDatabase(database),
    secondFactorRepository: createSecondFactorDatabase(database),
    notificationRepository: createNotificationDatabase(database),
    notificationSettingsRepository: createNotificationSettingsDatabase(database),
    pushRegistrationRepository: createPushRegistrationDatabase(database),
    pushSender,
    stravaConfig,
    ...(stravaConfig.mode === "strava" ? { stravaClient: createStravaHttpClient(stravaConfig) } : {}),
    stravaConnectionRepository: createStravaConnectionDatabase(database),
    mailer,
    now: () => new Date(),
    appBaseUrl,
    cookieSecure: config.cookieSecure,
    clientAddress,
    docsAccess,
    ...(avatarStorage === undefined ? {} : { avatarStorage }),
    ...(background === undefined ? {} : { background }),
    ...(profileEvents === undefined ? {} : { profileEvents }),
  })
  return { app, pool, config }
}
