import { z } from "@hono/zod-openapi"
import { createApp } from "./app"
import { createKyselySessionRepository } from "./identity/repositories/kysely-session-repository"
import { createKyselyUserRepository } from "./identity/repositories/kysely-user-repository"
import { parseConfig } from "./shared/config"
import { configureLog } from "./shared/log"
import { createCheckDatabase, createDatabase, createPool } from "./shared/database"

const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(process.env["PORT"])
const config = parseConfig(process.env)
configureLog({ serviceRevision: config.serviceRevision })
const pool = createPool(config.databaseUrl)
const database = createDatabase(pool)

const app = createApp({
  checkDatabase: createCheckDatabase(pool),
  userRepository: createKyselyUserRepository(database),
  sessionRepository: createKyselySessionRepository(database),
  now: () => new Date(),
  cookieSecure: config.cookieSecure,
})

export default { port, fetch: app.fetch }
