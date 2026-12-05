import { AsyncLocalStorage } from "node:async_hooks"

import type pg from "pg"

// Workers forbid reusing I/O objects (sockets) across requests, but the app is built once per isolate (D4).
// The app holds this delegate; each request runs inside `run` so `connect` reaches that request's own pool.
export const createRequestPool = () => {
  const storage = new AsyncLocalStorage<pg.Pool>()
  // Only what Kysely's PostgresDriver and createCheckDatabase call; the cast keeps those signatures unchanged.
  const pool = {
    connect: async () => {
      const current = storage.getStore()
      if (current === undefined) throw new Error("database connection requested outside a request")
      return current.connect()
    },
    // The worker ends each request's pool itself; Kysely never destroys this delegate.
    end: async () => {},
  } as unknown as pg.Pool
  return { pool, run: <T>(requestPool: pg.Pool, fn: () => T): T => storage.run(requestPool, fn) }
}
