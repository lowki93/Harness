import { describe, expect, test } from "bun:test"

import { createRequestPool } from "../../src/shared/request-pool"

const fakePool = (name: string) => ({ connect: async () => name, end: async () => {} }) as never

describe("createRequestPool", () => {
  test("forwards connect to the pool of the running request, even across awaits", async () => {
    const scope = createRequestPool()

    const run = (name: string) =>
      scope.run(fakePool(name), async () => {
        await Promise.resolve()
        return (await scope.pool.connect()) as unknown
      })

    expect(await Promise.all([run("a"), run("b")])).toEqual(["a", "b"])
  })

  test("rejects a connection outside any request", () => {
    expect(createRequestPool().pool.connect()).rejects.toThrow("outside a request")
  })

  test("ignores end: the request's own pool is ended by the worker", async () => {
    const scope = createRequestPool()

    await scope.pool.end()
  })
})
