import { z } from "@hono/zod-openapi"
import { createApp } from "./app"
import { createSessionDatabase } from "./identity/database/session-database"
import { createUserDatabase } from "./identity/database/user-database"
import { parseConfig, parseMailConfig } from "./shared/config"
import { configureLog } from "./shared/log"
import { createCheckDatabase, createDatabase, createPool } from "./shared/database"

const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(process.env["PORT"])
const config = parseConfig(process.env)
// Validates the SMTP settings at startup; sign-up verification will wire the mailer.
parseMailConfig(process.env)
configureLog({ serviceRevision: config.serviceRevision })
const pool = createPool(config.databaseUrl)
const database = createDatabase(pool)

const app = createApp({
  checkDatabase: createCheckDatabase(pool),
  userRepository: createUserDatabase(database),
  sessionRepository: createSessionDatabase(database),
  now: () => new Date(),
  cookieSecure: config.cookieSecure,
})

export default { port, fetch: app.fetch }
