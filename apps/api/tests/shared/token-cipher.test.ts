import { describe, expect, test } from "bun:test"

import { createTokenCipher } from "../../src/shared/token-cipher"

const key = Buffer.alloc(32, 7).toString("base64")
const otherKey = Buffer.alloc(32, 9).toString("base64")

describe("createTokenCipher", () => {
  test("opens what it sealed for the same user", async () => {
    const cipher = createTokenCipher(key)

    const sealed = await cipher.seal("access-token-123", "user-1")

    expect(await cipher.open(sealed, "user-1")).toBe("access-token-123")
  })

  test("never stores the plaintext", async () => {
    const sealed = await createTokenCipher(key).seal("access-token-123", "user-1")

    expect(sealed).not.toBe("access-token-123")
    expect(sealed).not.toContain("access-token-123")
  })

  test("seals the same value differently each time", async () => {
    const cipher = createTokenCipher(key)

    expect(await cipher.seal("same", "user-1")).not.toBe(await cipher.seal("same", "user-1"))
  })

  test("refuses a ciphertext that belongs to another user", async () => {
    const cipher = createTokenCipher(key)
    const sealed = await cipher.seal("access-token-123", "user-1")

    expect(await cipher.open(sealed, "user-2")).toBeUndefined()
  })

  test("refuses a tampered ciphertext", async () => {
    const cipher = createTokenCipher(key)
    const sealed = await cipher.seal("access-token-123", "user-1")
    const [version, iv, body] = sealed.split(".")
    const flipped = Buffer.from(body ?? "", "base64url")
    flipped[0] = (flipped[0] ?? 0) ^ 1

    expect(await cipher.open(`${version}.${iv}.${flipped.toString("base64url")}`, "user-1")).toBeUndefined()
  })

  test("refuses a ciphertext sealed with another key", async () => {
    const sealed = await createTokenCipher(otherKey).seal("access-token-123", "user-1")

    expect(await createTokenCipher(key).open(sealed, "user-1")).toBeUndefined()
  })

  test("refuses malformed input", async () => {
    const cipher = createTokenCipher(key)

    expect(await cipher.open("not-a-ciphertext", "user-1")).toBeUndefined()
    expect(await cipher.open("v1.a", "user-1")).toBeUndefined()
  })
})
