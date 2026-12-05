import { AsyncLocalStorage } from "node:async_hooks"

import type { DelegatePool } from "./database"
import type { Mailer } from "./mailer"

interface RequestScope {
  readonly pool: DelegatePool
  readonly waitUntil: (promise: Promise<unknown>) => void
}

// Workers forbid reusing I/O objects (sockets) across requests, but the app is built once per isolate (D4).
// The app holds this delegate; each request runs inside `run` so `connect` reaches that request's own pool,
// and `keepAlive` registers the request's fire-and-forget sends with its `waitUntil` (cancelled otherwise).
export const createRequestPool = () => {
  const storage = new AsyncLocalStorage<RequestScope>()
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
      storage.getStore()?.waitUntil(sending)
      return sending
    },
  })
  return {
    pool,
    keepAlive,
    run: <T>(requestPool: DelegatePool, waitUntil: RequestScope["waitUntil"], fn: () => T): T =>
      storage.run({ pool: requestPool, waitUntil }, fn),
  }
}
