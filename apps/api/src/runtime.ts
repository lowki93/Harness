import type pg from "pg"

import { createApp } from "./app"
import { createEmailChangeDatabase } from "./identity/database/email-change-database"
import { createEmailVerificationDatabase } from "./identity/database/email-verification-database"
import { createPasswordResetDatabase } from "./identity/database/password-reset-database"
import { createSessionDatabase } from "./identity/database/session-database"
import { createUserDatabase } from "./identity/database/user-database"
import type { ClientAddress } from "./shared/client-address"
import { parseConfig, parseMailerConfig } from "./shared/config"
import { createConsoleMailer } from "./shared/console-mailer"
import { createCheckDatabase, createDatabase, createPool } from "./shared/database"
import { configureLog } from "./shared/log"
import { createMailjetMailer } from "./shared/mailjet-mailer"

// Wiring shared by the Bun entry (once) and the Worker (per request): env record -> config, log, pool, app.
export const createRuntime = (
  env: Record<string, string | undefined>,
  clientAddress: ClientAddress,
  // The Worker passes a per-request delegate (D12) so the app itself can live as long as the isolate.
  poolFor: (databaseUrl: string) => pg.Pool = createPool,
) => {
  const config = parseConfig(env)
  // Validates the mail settings up front: console mode needs none, Mailjet mode fails fast.
  const mailerConfig = parseMailerConfig(env)
  const mailer = mailerConfig.mode === "console" ? createConsoleMailer() : createMailjetMailer(mailerConfig.mailjet)
  configureLog({ serviceRevision: config.serviceRevision, environment: config.environment })
  const pool = poolFor(config.databaseUrl)
  const database = createDatabase(pool)

  const app = createApp({
    checkDatabase: createCheckDatabase(pool),
    userRepository: createUserDatabase(database),
    sessionRepository: createSessionDatabase(database),
    emailVerificationRepository: createEmailVerificationDatabase(database),
    emailChangeRepository: createEmailChangeDatabase(database),
    passwordResetRepository: createPasswordResetDatabase(database),
    mailer,
    now: () => new Date(),
    cookieSecure: config.cookieSecure,
    clientAddress,
  })
  return { app, pool, config }
}
