import { describe, expect, test } from "bun:test"

import { createRequestPool } from "../../src/shared/request-pool"

const fakePool = (name: string) => ({ connect: async () => name, end: async () => {} }) as never
const noWait = () => {}

describe("createRequestPool", () => {
  test("forwards connect to the pool of the running request, even across awaits", async () => {
    const scope = createRequestPool()

    const run = (name: string) =>
      scope.run(fakePool(name), noWait, async () => {
        await Promise.resolve()
        return (await scope.pool.connect()) as unknown
      })

    expect(await Promise.all([run("a"), run("b")])).toEqual(["a", "b"])
  })

  test("rejects a connection outside any request", async () => {
    await expect(createRequestPool().pool.connect()).rejects.toThrow("outside a request")
  })

  test("ignores end: the request's own pool is ended by the worker", async () => {
    const scope = createRequestPool()

    await expect(scope.pool.end()).resolves.toBeUndefined()
  })

  test("registers each send started during a request with that request's waitUntil", async () => {
    const scope = createRequestPool()
    const sent: string[] = []
    const mailer = scope.keepAlive({
      send: async (message) => {
        sent.push(message.to)
        return { ok: true }
      },
    })
    const waitedA: Promise<unknown>[] = []
    const waitedB: Promise<unknown>[] = []
    const message = (to: string) => ({ to, template: "password-changed" as const, variables: { changedAt: "now" } })

    await Promise.all([
      scope.run(fakePool("a"), (p) => void waitedA.push(p), async () => {
        void mailer.send(message("a@x.test"))
      }),
      scope.run(fakePool("b"), (p) => void waitedB.push(p), async () => {
        void mailer.send(message("b@x.test"))
      }),
    ])

    expect(waitedA).toHaveLength(1)
    expect(waitedB).toHaveLength(1)
    expect(await waitedA[0]).toEqual({ ok: true })
    expect(sent.sort()).toEqual(["a@x.test", "b@x.test"])
  })

  test("sends outside a request still go through unregistered", async () => {
    const mailer = createRequestPool().keepAlive({ send: async () => ({ ok: true }) })

    expect(await mailer.send({ to: "a@x.test", template: "password-changed", variables: { changedAt: "now" } })).toEqual({
      ok: true,
    })
  })
})
