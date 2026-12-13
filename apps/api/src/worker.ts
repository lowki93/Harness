import { createRuntime } from "./runtime"
import { cloudflareClientAddress } from "./shared/client-address"
import { createPool } from "./shared/database"
import { logError } from "./shared/log"
import type { ProfileEvents } from "./shared/profile-events"
import { createRequestPool } from "./shared/request-pool"
import type { DurableObjectNamespace } from "./worker/durable-object-types"
import { createDurableProfileEvents } from "./worker/durable-profile-events"

export { ProfileHubObject } from "./worker/profile-hub-object"

// Hand-written on purpose (no workers-types package): vars and secrets are strings, PROFILE_HUB is the Durable Object binding.
export interface Env {
  readonly [name: string]: string | DurableObjectNamespace | undefined
  readonly PROFILE_HUB?: DurableObjectNamespace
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
  // Resolves once the request's background tasks and sends finished; they may still query its pool.
  readonly settled: (pool: RequestPool) => Promise<void>
}

const PREFIX = "/api"
const WELL_KNOWN = "/.well-known/"

// Only the exact /api segment is stripped: /api -> /, /api/x -> /x, /apix stays unrouted.
// /.well-known/* reaches the app as is (D15).
const stripPrefix = (request: Request) => {
  const url = new URL(request.url)
  if (url.pathname.startsWith(WELL_KNOWN)) return request
  if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return undefined
  url.pathname = url.pathname.slice(PREFIX.length) || "/"
  return new Request(url.toString(), request)
}

// The runtime config reads strings only: bindings are passed on their own.
export const stringVars = (env: Env): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(env).filter(([, value]) => typeof value === "string" || value === undefined)) as Record<
    string,
    string | undefined
  >

// Without the binding the app keeps its default in-process fan-out (per isolate).
export const profileEventsFor = (env: Env): ProfileEvents | undefined =>
  env.PROFILE_HUB === undefined ? undefined : createDurableProfileEvents(env.PROFILE_HUB)

export const createWorkerHandler = (build: (env: Env) => WorkerRuntime) => {
  let runtime: WorkerRuntime | undefined
  return {
    async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
      // run_worker_first only sends /api/* and /.well-known/* here, so anything else is a misrouted request.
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
        // Close the request's pool once the response is sent and its background work (dead-token pruning) is done.
        ctx.waitUntil(current.settled(pool).then(() => pool.end()))
      }
    },
  }
}

export default createWorkerHandler((env) => {
  const requestPool = createRequestPool()
  const profileEvents = profileEventsFor(env)
  const { app, config } = createRuntime(stringVars(env), cloudflareClientAddress, {
    ...(profileEvents === undefined ? {} : { profileEvents }),
    poolFor: () => requestPool.pool,
    decorateMailer: requestPool.keepAlive,
    background: requestPool.background,
  })
  return {
    fetch: (request) => app.fetch(request),
    // The pool is created lazily by pg: no socket opens until a query runs.
    openPool: () => createPool(config.databaseUrl),
    withPool: (pool, waitUntil, run) => requestPool.run(pool as ReturnType<typeof createPool>, waitUntil, run),
    settled: (pool) => requestPool.settled(pool as ReturnType<typeof createPool>),
  }
})
