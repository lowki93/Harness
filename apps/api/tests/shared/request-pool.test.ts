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
    let ended = 0
    const requestPool = { connect: async () => "x", end: async () => void (ended += 1) } as never

    await scope.run(requestPool, noWait, async () => {
      await expect(scope.pool.end()).resolves.toBeUndefined()
    })

    expect(ended).toBe(0)
  })

  test("a waitUntil that throws never makes send throw", async () => {
    const scope = createRequestPool()
    const mailer = scope.keepAlive({ send: async () => ({ ok: true }) })
    const throwing = () => {
      throw new TypeError("Illegal invocation")
    }

    const result = await scope.run(fakePool("a"), throwing, () =>
      mailer.send({ to: "a@x.test", template: "password-changed", variables: { changedAt: "now" } }),
    )

    expect(result).toEqual({ ok: true })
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

describe("createRequestPool background", () => {
  test("registers a task started during a request with that request's waitUntil", async () => {
    const scope = createRequestPool()
    const waited: Promise<unknown>[] = []
    const task = Promise.resolve("done")

    scope.run(fakePool("a"), (promise) => void waited.push(promise), () => scope.background(task))

    expect(waited).toEqual([task])
  })

  test("a waitUntil that throws never makes background throw", () => {
    const scope = createRequestPool()
    const throwing = () => {
      throw new TypeError("Illegal invocation")
    }

    expect(() => scope.run(fakePool("a"), throwing, () => scope.background(Promise.resolve()))).not.toThrow()
  })

  test("a task started outside a request is left to run unregistered", async () => {
    let ran = false

    createRequestPool().background(Promise.resolve().then(() => void (ran = true)))
    await Promise.resolve()

    expect(ran).toBe(true)
  })
})


describe("createRequestPool settled", () => {
  test("waits for every background task and send of the request, failed ones included", async () => {
    const scope = createRequestPool()
    const mailer = scope.keepAlive({ send: async () => ({ ok: true }) })
    const requestPool = fakePool("a")
    const finished: string[] = []
    const later = (name: string, fail = false) =>
      new Promise<void>((resolve, reject) =>
        setTimeout(() => {
          finished.push(name)
          if (fail) reject(new Error("boom"))
          else resolve()
        }, 5),
      )

    scope.run(requestPool, noWait, () => {
      scope.background(later("first", true))
      scope.background(later("second"))
      void mailer.send({ to: "a@x.test", template: "password-changed", variables: { changedAt: "now" } })
    })
    await scope.settled(requestPool)

    expect(finished.sort()).toEqual(["first", "second"])
  })

  test("also waits for a task that a background task starts", async () => {
    const scope = createRequestPool()
    const requestPool = fakePool("a")
    let nestedDone = false

    scope.run(requestPool, noWait, () =>
      scope.background(
        Promise.resolve().then(() =>
          scope.background(new Promise<void>((resolve) => setTimeout(() => ((nestedDone = true), resolve()), 5))),
        ),
      ),
    )
    await scope.settled(requestPool)

    expect(nestedDone).toBe(true)
  })

  test("a request with no background work settles at once", async () => {
    const scope = createRequestPool()

    await expect(scope.settled(fakePool("a"))).resolves.toBeUndefined()
  })
})
