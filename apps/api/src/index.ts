import { z } from "@hono/zod-openapi"
import { createApp } from "./app"
import { createSessionDatabase } from "./identity/database/session-database"
import { createEmailChangeDatabase } from "./identity/database/email-change-database"
import { createEmailVerificationDatabase } from "./identity/database/email-verification-database"
import { createPasswordResetDatabase } from "./identity/database/password-reset-database"
import { createUserDatabase } from "./identity/database/user-database"
import { parseConfig, parseMailConfig } from "./shared/config"
import { configureLog } from "./shared/log"
import { createCheckDatabase, createDatabase, createPool } from "./shared/database"
import { createSmtpMailer } from "./shared/smtp-mailer"

const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(process.env["PORT"])
const config = parseConfig(process.env)
// Validates the SMTP settings at startup.
const mailConfig = parseMailConfig(process.env)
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
  mailer: createSmtpMailer(mailConfig),
  now: () => new Date(),
  cookieSecure: config.cookieSecure,
})

export default { port, fetch: app.fetch }
