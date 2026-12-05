import { describe, expect, test } from "bun:test"

import { createWorkerHandler, type Env, type WorkerApp, type WorkerContext } from "../src/worker"

const setup = () => {
  const seen: { url: string; method: string; env?: Env }[] = []
  const closed: number[] = []
  const waited: Promise<unknown>[] = []
  const ctx: WorkerContext = { waitUntil: (promise) => void waited.push(promise) }
  const build = (env: Env): WorkerApp => ({
    fetch: async (request) => {
      seen.push({ url: request.url, method: request.method, env })
      return new Response("from app", { status: 201 })
    },
    close: async () => void closed.push(1),
  })
  return { seen, closed, waited, ctx, handler: createWorkerHandler(build) }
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
    const { handler, seen, ctx } = setup()
    const env = { DATABASE_URL: "postgres://x", NODE_ENV: "staging" }

    await handler.fetch(new Request("https://h.test/api/health"), env, ctx)

    expect(seen[0]?.env).toBe(env)
  })

  test.each(["https://h.test/", "https://h.test/apix/health", "https://h.test/some/route"])(
    "answers 404 for %s without building the app",
    async (url) => {
      const { handler, seen, ctx } = setup()

      const response = await handler.fetch(new Request(url), {}, ctx)

      expect(response.status).toBe(404)
      expect(seen).toHaveLength(0)
    },
  )

  test("closes the app after the response through waitUntil", async () => {
    const { handler, closed, waited, ctx } = setup()

    await handler.fetch(new Request("https://h.test/api/health"), {}, ctx)
    await Promise.all(waited)

    expect(waited).toHaveLength(1)
    expect(closed).toEqual([1])
  })

  test("answers a uniform 500 when the app cannot be built", async () => {
    const handler = createWorkerHandler(() => {
      throw new Error("DATABASE_URL is missing")
    })
    const waited: Promise<unknown>[] = []

    const response = await handler.fetch(new Request("https://h.test/api/health"), {}, { waitUntil: (p) => void waited.push(p) })

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ code: "internal_error" })
  })
})
