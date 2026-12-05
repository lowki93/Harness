import { createRuntime } from "./runtime"
import { cloudflareClientAddress } from "./shared/client-address"
import { logError } from "./shared/log"

// Hand-written on purpose: the Worker uses strings only (vars and secrets), so no workers-types package is needed.
export interface Env {
  readonly [name: string]: string | undefined
}
export interface WorkerContext {
  readonly waitUntil: (promise: Promise<unknown>) => void
}
export interface WorkerApp {
  readonly fetch: (request: Request) => Response | Promise<Response>
  readonly close: () => Promise<void>
}

const PREFIX = "/api"

// Only the exact /api segment is stripped: /api -> /, /api/x -> /x, /apix stays unrouted.
const stripPrefix = (request: Request) => {
  const url = new URL(request.url)
  if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return undefined
  url.pathname = url.pathname.slice(PREFIX.length) || "/"
  return new Request(url.toString(), request)
}

export const createWorkerHandler = (build: (env: Env) => WorkerApp) => ({
  async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
    // run_worker_first only sends /api/* here, so anything else is a misrouted request.
    const rewritten = stripPrefix(request)
    if (rewritten === undefined) return Response.json({ code: "not_found" }, { status: 404 })
    let app: WorkerApp
    try {
      app = build(env)
    } catch (error) {
      // A missing or invalid variable: log the reason (names only, never values) and answer the uniform 500.
      logError("worker_config_failed", error)
      return Response.json({ code: "internal_error" }, { status: 500 })
    }
    try {
      return await app.fetch(rewritten)
    } finally {
      // The pool is per request (D12): close it once the response is sent.
      ctx.waitUntil(app.close())
    }
  },
})

export default createWorkerHandler((env) => {
  const { app, pool } = createRuntime(env, cloudflareClientAddress)
  return { fetch: (request) => app.fetch(request), close: () => pool.end() }
})
