import { createRuntime } from "./runtime"
import { cloudflareClientAddress } from "./shared/client-address"
import { createPool } from "./shared/database"
import { logError } from "./shared/log"
import { createRequestPool } from "./shared/request-pool"

// Hand-written on purpose: the Worker uses strings only (vars and secrets), so no workers-types package is needed.
export interface Env {
  readonly [name: string]: string | undefined
}
export interface WorkerContext {
  readonly waitUntil: (promise: Promise<unknown>) => void
}
export interface RequestPool {
  readonly end: () => Promise<void>
}
// Built once per isolate: the app (services, throttles, mailer, config) lives across requests (D4).
// Only the pool is per request (D12): Workers forbid reusing I/O objects across requests.
export interface WorkerRuntime {
  readonly fetch: (request: Request) => Response | Promise<Response>
  readonly openPool: () => RequestPool
  readonly withPool: <T>(pool: RequestPool, waitUntil: WorkerContext["waitUntil"], run: () => T) => T
}

const PREFIX = "/api"

// Only the exact /api segment is stripped: /api -> /, /api/x -> /x, /apix stays unrouted.
const stripPrefix = (request: Request) => {
  const url = new URL(request.url)
  if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return undefined
  url.pathname = url.pathname.slice(PREFIX.length) || "/"
  return new Request(url.toString(), request)
}

export const createWorkerHandler = (build: (env: Env) => WorkerRuntime) => {
  let runtime: WorkerRuntime | undefined
  return {
    async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
      // run_worker_first only sends /api/* here, so anything else is a misrouted request.
      const rewritten = stripPrefix(request)
      if (rewritten === undefined) return Response.json({ code: "not_found" }, { status: 404 })
      try {
        // A failed build is not cached: the next request retries it.
        runtime ??= build(env)
      } catch (error) {
        // A missing or invalid variable: log the reason (names only, never values) and answer the uniform 500.
        logError("worker_config_failed", error)
        return Response.json({ code: "internal_error" }, { status: 500 })
      }
      const current = runtime
      const pool = current.openPool()
      try {
        return await current.withPool(pool, (promise) => ctx.waitUntil(promise), () => current.fetch(rewritten))
      } finally {
        // Close the request's pool once the response is sent.
        ctx.waitUntil(pool.end())
      }
    },
  }
}

export default createWorkerHandler((env) => {
  const requestPool = createRequestPool()
  const { app, config } = createRuntime(env, cloudflareClientAddress, {
    poolFor: () => requestPool.pool,
    decorateMailer: requestPool.keepAlive,
    background: requestPool.background,
  })
  return {
    fetch: (request) => app.fetch(request),
    // The pool is created lazily by pg: no socket opens until a query runs.
    openPool: () => createPool(config.databaseUrl),
    withPool: (pool, waitUntil, run) => requestPool.run(pool as ReturnType<typeof createPool>, waitUntil, run),
  }
})
