import { describe, expect, test } from "bun:test"

import { hashPassword, verifyPassword } from "../../src/shared/password"

const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64")

// Independent reference: a hash computed straight from WebCrypto with known inputs.
const referenceHash = async (password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256)
  return `$pbkdf2-sha256$i=${iterations}$${encode(salt)}$${encode(new Uint8Array(bits))}`
}

describe("hashPassword", () => {
  test("produces a pbkdf2-sha256 string with 100000 iterations, a 16-byte salt and a 32-byte hash", async () => {
    const stored = await hashPassword("correct horse")

    const [empty, scheme, iterations, salt, hash, ...rest] = stored.split("$")
    expect(empty).toBe("")
    expect(scheme).toBe("pbkdf2-sha256")
    expect(iterations).toBe("i=100000")
    expect(Buffer.from(salt ?? "", "base64")).toHaveLength(16)
    expect(Buffer.from(hash ?? "", "base64")).toHaveLength(32)
    expect(rest).toEqual([])
  })

  test("salts every hash differently", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"))
  })
})

describe("verifyPassword", () => {
  test("accepts the password that was hashed", async () => {
    expect(await verifyPassword("correct horse", await hashPassword("correct horse"))).toBe(true)
  })

  test("rejects another password", async () => {
    expect(await verifyPassword("wrong horse", await hashPassword("correct horse"))).toBe(false)
  })

  test("accepts a hash computed independently with known inputs", async () => {
    const stored = await referenceHash("pässword", new Uint8Array(16).fill(7), 100000)
    expect(await verifyPassword("pässword", stored)).toBe(true)
  })

  test("honours the iteration count stored in the hash", async () => {
    const stored = await referenceHash("secret", new Uint8Array(16).fill(1), 1000)
    expect(await verifyPassword("secret", stored)).toBe(true)
  })

  test("rejects an iteration count above the maximum or below one", async () => {
    const salt = new Uint8Array(16).fill(1)
    const tooMany = await referenceHash("secret", salt, 100001)
    const zero = (await referenceHash("secret", salt, 1)).replace("i=1$", "i=0$")
    expect(await verifyPassword("secret", tooMany)).toBe(false)
    expect(await verifyPassword("secret", zero)).toBe(false)
  })

  test("rejects malformed and foreign hashes without throwing", async () => {
    const argon2 = "$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$aGFzaA"
    const malformed = ["", "nonsense", argon2, "$pbkdf2-sha256$i=abc$AAAA$AAAA", "$pbkdf2-sha256$i=1000$AAAA"]
    for (const stored of malformed) {
      expect(await verifyPassword("secret", stored)).toBe(false)
    }
  })
})
