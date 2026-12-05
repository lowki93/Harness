import { describe, expect, test } from "bun:test"
import { Hono } from "hono"

import { bunClientAddress } from "../../src/shared/bun-client-address"
import { cloudflareClientAddress } from "../../src/shared/client-address"

const addressSeenBy = async (resolve: (context: never) => string, init: RequestInit = {}, env?: unknown) => {
  let seen = ""
  const app = new Hono()
  app.get("/", (context) => {
    seen = resolve(context as never)
    return context.text("ok")
  })
  await app.request("/", init, env)
  return seen
}

describe("cloudflareClientAddress", () => {
  test("reads CF-Connecting-IP", async () => {
    expect(await addressSeenBy(cloudflareClientAddress, { headers: { "cf-connecting-ip": "203.0.113.9" } })).toBe("203.0.113.9")
  })

  test("falls into the shared bucket without the header", async () => {
    expect(await addressSeenBy(cloudflareClientAddress)).toBe("unknown")
  })

  test("ignores X-Forwarded-For", async () => {
    expect(await addressSeenBy(cloudflareClientAddress, { headers: { "x-forwarded-for": "198.51.100.1" } })).toBe("unknown")
  })
})

describe("bunClientAddress", () => {
  test("reads the connection address from the Bun server", async () => {
    const env = { requestIP: () => ({ address: "203.0.113.7", family: "IPv4", port: 5000 }) }
    expect(await addressSeenBy(bunClientAddress, {}, env)).toBe("203.0.113.7")
  })

  test("falls into the shared bucket without a Bun server", async () => {
    expect(await addressSeenBy(bunClientAddress)).toBe("unknown")
  })
})
