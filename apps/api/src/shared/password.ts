// Runtime-neutral password hashing (WebCrypto only), so the same code runs on Bun and on Cloudflare Workers.
// Stored format: $pbkdf2-sha256$i=<iterations>$<base64 salt>$<base64 hash>

// 100000 is the maximum iteration count Workers accepts for PBKDF2.
const ITERATIONS = 100_000
const SALT_BYTES = 16
const HASH_BYTES = 32
const PREFIX = "pbkdf2-sha256"

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

const fromBase64 = (value: string) => {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
  } catch {
    return undefined
  }
}

const derive = async (password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, HASH_BYTES * 8)
  return new Uint8Array(bits)
}

export const hashPassword = async (password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const hash = await derive(password, salt, ITERATIONS)
  return `$${PREFIX}$i=${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`
}

export const verifyPassword = async (password: string, stored: string) => {
  const [empty, scheme, params, encodedSalt, encodedHash, ...rest] = stored.split("$")
  const iterations = /^i=(\d+)$/.exec(params ?? "")?.[1]
  if (empty !== "" || scheme !== PREFIX || iterations === undefined || rest.length > 0) return false
  const count = Number(iterations)
  if (!Number.isSafeInteger(count) || count < 1 || count > ITERATIONS) return false
  const salt = fromBase64(encodedSalt ?? "")
  const expected = fromBase64(encodedHash ?? "")
  if (salt === undefined || expected === undefined || salt.length === 0 || expected.length !== HASH_BYTES) return false

  const actual = await derive(password, salt, count)
  let difference = 0
  for (let index = 0; index < actual.length; index++) difference |= actual[index]! ^ expected[index]!
  return difference === 0
}
