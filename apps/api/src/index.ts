import { z } from "@hono/zod-openapi"
import { createApp } from "./app"
import { createSessionDatabase } from "./identity/database/session-database"
import { createEmailChangeDatabase } from "./identity/database/email-change-database"
import { createEmailVerificationDatabase } from "./identity/database/email-verification-database"
import { createPasswordResetDatabase } from "./identity/database/password-reset-database"
import { createUserDatabase } from "./identity/database/user-database"
import { parseConfig, parseMailerConfig } from "./shared/config"
import { configureLog } from "./shared/log"
import { createCheckDatabase, createDatabase, createPool } from "./shared/database"
import { createConsoleMailer } from "./shared/console-mailer"
import { createMailjetMailer } from "./shared/mailjet-mailer"

const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(process.env["PORT"])
const config = parseConfig(process.env)
// Validates the mail settings at startup: console mode needs none, Mailjet mode fails fast.
const mailerConfig = parseMailerConfig(process.env)
const mailer = mailerConfig.mode === "console" ? createConsoleMailer() : createMailjetMailer(mailerConfig.mailjet)
configureLog({ serviceRevision: config.serviceRevision })
const pool = createPool(config.databaseUrl)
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
})

export default { port, fetch: app.fetch }
