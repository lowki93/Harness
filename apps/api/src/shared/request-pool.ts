import { AsyncLocalStorage } from "node:async_hooks"

import type { DelegatePool } from "./database"
import { logError } from "./log"
import type { Mailer } from "./mailer"

// Runs a best-effort task after the response. The Worker binds it to the request's waitUntil; elsewhere it just runs.
export type Background = (task: Promise<unknown>) => void

interface RequestScope {
  readonly pool: DelegatePool
  readonly waitUntil: (promise: Promise<unknown>) => void
  // Every send and background task of the request, so its pool is ended only once they settle.
  readonly tasks: Promise<unknown>[]
}

// Workers forbid reusing I/O objects (sockets) across requests, but the app is built once per isolate (D4).
// The app holds this delegate; each request runs inside `run` so `connect` reaches that request's own pool,
// and `keepAlive` registers the request's fire-and-forget sends with its `waitUntil` (cancelled otherwise).
export const createRequestPool = () => {
  const storage = new AsyncLocalStorage<RequestScope>()
  const scopes = new WeakMap<DelegatePool, RequestScope>()
  const pool: DelegatePool = {
    connect: async () => {
      const current = storage.getStore()
      if (current === undefined) throw new Error("database connection requested outside a request")
      return current.pool.connect()
    },
    // The worker ends each request's pool itself; Kysely never destroys this delegate.
    end: async () => {},
    options: {},
  }
  const keepAlive = (mailer: Mailer): Mailer => ({
    send: (message) => {
      const sending = mailer.send(message)
      try {
        const current = storage.getStore()
        current?.tasks.push(sending)
        current?.waitUntil(sending)
      } catch (error) {
        // A failed registration must never fail the request: the send still runs, only unregistered.
        logError("mail_keep_alive_failed", error)
      }
      return sending
    },
  })
  const background: Background = (task) => {
    try {
      const current = storage.getStore()
      current?.tasks.push(task)
      current?.waitUntil(task)
    } catch (error) {
      // As for sends: a failed registration never fails the request; the task still runs, only unregistered.
      logError("background_keep_alive_failed", error)
    }
  }
  return {
    pool,
    keepAlive,
    background,
    run: <T>(requestPool: DelegatePool, waitUntil: RequestScope["waitUntil"], fn: () => T): T => {
      const scope: RequestScope = { pool: requestPool, waitUntil, tasks: [] }
      scopes.set(requestPool, scope)
      return storage.run(scope, fn)
    },
    // Resolves once every task the request started has finished, a failed one included, and the ones those started.
    // The worker ends the request's pool after this: a background write (dead-token pruning) still needs it.
    settled: async (requestPool: DelegatePool): Promise<void> => {
      const tasks = scopes.get(requestPool)?.tasks ?? []
      let seen = 0
      while (seen < tasks.length) {
        const batch = tasks.slice(seen)
        seen = tasks.length
        await Promise.allSettled(batch)
      }
    },
  }
}
