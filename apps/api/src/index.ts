import { z } from "@hono/zod-openapi"
import { createApp } from "./app"
import { createKyselyAccountStore } from "./kysely-account-store"
import { parseConfig } from "./config"
import { configureLog } from "./log"
import { createCheckDatabase, createDatabase, createPool } from "./database"

const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(process.env["PORT"])
const config = parseConfig(process.env)
configureLog({ serviceRevision: config.serviceRevision })
const pool = createPool(config.databaseUrl)

const app = createApp({
  checkDatabase: createCheckDatabase(pool),
  accountStore: createKyselyAccountStore(createDatabase(pool)),
  now: () => new Date(),
  cookieSecure: config.cookieSecure,
})

export default { port, fetch: app.fetch }
