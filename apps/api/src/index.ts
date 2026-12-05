import { z } from "@hono/zod-openapi"

import { createRuntime } from "./runtime"
import { bunClientAddress } from "./shared/bun-client-address"

const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(process.env["PORT"])
const { app } = createRuntime(process.env, bunClientAddress)

export default { port, fetch: app.fetch }
