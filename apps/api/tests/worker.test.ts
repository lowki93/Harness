import { describe, expect, test } from "bun:test"

import type { DurableObjectNamespace } from "../src/worker/durable-object-types"
import { createRequestPool } from "../src/shared/request-pool"
import { createWorkerHandler, profileEventsFor, stringVars, type Env, type RequestPool, type WorkerContext, type WorkerRuntime } from "../src/worker"

interface FakePool extends RequestPool {
  readonly id: number
  closed: boolean
}

const setup = () => {
  const seen: { url: string; method: string; poolId: number | undefined }[] = []
  const pools: FakePool[] = []
  const builds: Env[] = []
  const waited: Promise<unknown>[] = []
  const ctx: WorkerContext = { waitUntil: (promise) => void waited.push(promise) }
  const waitUntilSeen: WorkerContext["waitUntil"][] = []
  let current: FakePool | undefined
  const build = (env: Env): WorkerRuntime => {
    builds.push(env)
    return {
      fetch: async (request) => {
        seen.push({ url: request.url, method: request.method, poolId: current?.id })
        return new Response("from app", { status: 201 })
      },
      openPool: () => {
        const pool: FakePool = { id: pools.length + 1, closed: false, end: async () => void (pool.closed = true) }
        pools.push(pool)
        return pool
      },
      withPool: (pool, waitUntil, run) => {
        waitUntilSeen.push(waitUntil)
        current = pool as FakePool
        return run()
      },
      settled: async () => {},
    }
  }
  return { seen, pools, builds, waited, waitUntilSeen, ctx, handler: createWorkerHandler(build) }
}

describe("worker fetch", () => {
  test.each([
    ["https://h.test/api/health", "https://h.test/health"],
    ["https://h.test/api/v1/users/me?a=1&b=2", "https://h.test/v1/users/me?a=1&b=2"],
    ["https://h.test/api", "https://h.test/"],
    ["https://h.test/api/", "https://h.test/"],
    ["https://h.test/api?x=1", "https://h.test/?x=1"],
  ])("rewrites %s to %s for the app", async (incoming, expected) => {
    const { handler, seen, ctx } = setup()

    const response = await handler.fetch(new Request(incoming, { method: "POST", body: "{}" }), { A: "1" }, ctx)

    expect(response.status).toBe(201)
    expect(seen[0]?.url).toBe(expected)
    expect(seen[0]?.method).toBe("POST")
  })

  test("builds the app from the env record", async () => {
    const { handler, builds, ctx } = setup()
    const env = { DATABASE_URL: "postgres://x", NODE_ENV: "staging" }

    await handler.fetch(new Request("https://h.test/api/health"), env, ctx)

    expect(builds[0]).toBe(env)
  })

  test("forwards /.well-known/* to the app without the /api strip", async () => {
    const { handler, seen, ctx } = setup()

    const response = await handler.fetch(new Request("https://h.test/.well-known/assetlinks.json"), {}, ctx)

    expect(response.status).toBe(201)
    expect(seen[0]?.url).toBe("https://h.test/.well-known/assetlinks.json")
  })

  test("runs the Worker first for /.well-known/* in both asset blocks of wrangler.jsonc", async () => {
    const config = await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text()

    expect(config.match(/"run_worker_first": \["\/api\/\*", "\/\.well-known\/\*"\]/g)).toHaveLength(2)
  })

  test.each(["https://h.test/", "https://h.test/apix/health", "https://h.test/some/route"])(
    "answers 404 for %s without building the app",
    async (url) => {
      const { handler, seen, builds, ctx } = setup()

      const response = await handler.fetch(new Request(url), {}, ctx)

      expect(response.status).toBe(404)
      expect(seen).toHaveLength(0)
      expect(builds).toHaveLength(0)
    },
  )

  test("reuses one app across requests so its state survives", async () => {
    const { handler, builds, ctx } = setup()

    await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)
    await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)

    expect(builds).toHaveLength(1)
  })

  test("gives each request its own pool and closes it through waitUntil after the response", async () => {
    const { handler, seen, pools, waited, ctx } = setup()

    await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)
    await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)
    await Promise.all(waited)

    expect(seen.map((entry) => entry.poolId)).toEqual([1, 2])
    expect(waited).toHaveLength(2)
    expect(pools.map((pool) => pool.closed)).toEqual([true, true])
  })

  test("ends the request's pool only after its background tasks settle, so they can still use it (dead-token pruning)", async () => {
    const requestPool = createRequestPool()
    const order: string[] = []
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const ended: boolean[] = []
    const runtime: WorkerRuntime = {
      fetch: async () => {
        // Like pushAll: starts after the handler, queries the pool once the response is out.
        requestPool.background(
          gate.then(async () => {
            const client = await requestPool.pool.connect().catch((error: Error) => error)
            order.push(client instanceof Error ? `task failed: ${client.message}` : "task connected")
          }),
        )
        return new Response("ok")
      },
      openPool: () => ({
        connect: async () => {
          if (ended.length > 0) throw new Error("Cannot use a pool after calling end on the pool")
          return "client"
        },
        end: async () => {
          ended.push(true)
          order.push("pool ended")
        },
      }) as never,
      withPool: (pool, waitUntil, run) => requestPool.run(pool as never, waitUntil, run),
      settled: (pool) => requestPool.settled(pool as never),
    }
    const waited: Promise<unknown>[] = []
    const handler = createWorkerHandler(() => runtime)

    await handler.fetch(new Request("https://h.test/api/health"), {}, { waitUntil: (promise) => void waited.push(promise) })
    expect(order).toEqual([])
    release()
    await Promise.all(waited)

    expect(order).toEqual(["task connected", "pool ended"])
  })

  test("registers sends through a waitUntil bound to the context, as the Workers runtime requires", async () => {
    class StrictContext implements WorkerContext {
      readonly registered: Promise<unknown>[] = []
      #brand = true
      waitUntil(promise: Promise<unknown>): void {
        // The real runtime throws "Illegal invocation" when called with another `this`.
        if (!(#brand in (this ?? {}))) throw new TypeError("Illegal invocation")
        this.registered.push(promise)
      }
    }
    const { handler, waitUntilSeen } = setup()
    const ctx = new StrictContext()

    await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)
    const registeredSend = Promise.resolve("sent")
    waitUntilSeen[0]?.(registeredSend)

    expect(ctx.registered).toContain(registeredSend)
  })

  test("answers a uniform 500 when the app cannot be built and does not cache the failure", async () => {
    let attempts = 0
    const ok: WorkerRuntime = {
      fetch: async () => new Response("ok"),
      openPool: () => ({ end: async () => {} }),
      withPool: (_pool, _waitUntil, run) => run(),
      settled: async () => {},
    }
    const handler = createWorkerHandler(() => {
      attempts += 1
      if (attempts === 1) throw new Error("DATABASE_URL is missing")
      return ok
    })
    const ctx: WorkerContext = { waitUntil: () => {} }

    const failed = await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)
    const retried = await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)

    expect(failed.status).toBe(500)
    expect(await failed.json()).toEqual({ code: "internal_error" })
    expect(retried.status).toBe(200)
    expect(attempts).toBe(2)
  })
})

describe("worker env", () => {
  const sent: { name: string; path: string }[] = []
  const namespace: DurableObjectNamespace = {
    idFromName: (name) => ({ name }),
    get: (id) => ({
      fetch: async (request) => {
        sent.push({ name: (id as { name: string }).name, path: new URL(request.url).pathname })
        return new Response(null, { status: 204 })
      },
    }),
  }

  test("keeps only the string vars for the runtime config", () => {
    const env: Env = { DATABASE_URL: "postgres://x", NODE_ENV: "staging", PROFILE_HUB: namespace, UNSET: undefined }

    expect(stringVars(env)).toEqual({ DATABASE_URL: "postgres://x", NODE_ENV: "staging", UNSET: undefined })
  })

  test("wires the Durable Object adapter when the binding exists", async () => {
    const events = profileEventsFor({ PROFILE_HUB: namespace })

    await events?.close("u1", { kind: "all" })

    expect(sent).toEqual([{ name: "user_u1", path: "/close" }])
  })

  test("leaves the default fan-out when there is no binding", () => {
    expect(profileEventsFor({ NODE_ENV: "development" })).toBeUndefined()
  })
})
