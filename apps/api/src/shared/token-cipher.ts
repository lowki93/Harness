// AES-GCM sealing of the Strava tokens at rest (D23). The user id is bound as additional data, so a ciphertext copied to
// another user's row fails to open. Sealed form: `v1.<iv>.<ciphertext+tag>`, both base64url.
export interface TokenCipher {
  readonly seal: (plaintext: string, userId: string) => Promise<string>
  // Undefined for anything that is not a ciphertext sealed for this user with this key.
  readonly open: (sealed: string, userId: string) => Promise<string | undefined>
}

const Version = "v1"
const IvBytes = 12

export const createTokenCipher = (base64Key: string): TokenCipher => {
  let key: Promise<CryptoKey> | undefined
  // Imported on first use, so an app built with a bad key still starts (D33 is enforced by the config).
  const importKey = () => {
    key ??= crypto.subtle.importKey("raw", Buffer.from(base64Key, "base64"), "AES-GCM", false, ["encrypt", "decrypt"])
    return key
  }
  const additionalData = (userId: string) => new TextEncoder().encode(userId)

  return {
    seal: async (plaintext, userId) => {
      const iv = crypto.getRandomValues(new Uint8Array(IvBytes))
      const encrypted = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: additionalData(userId) },
        await importKey(),
        new TextEncoder().encode(plaintext),
      )
      return `${Version}.${Buffer.from(iv).toString("base64url")}.${Buffer.from(encrypted).toString("base64url")}`
    },
    open: async (sealed, userId) => {
      const [version, iv, body, ...rest] = sealed.split(".")
      if (version !== Version || iv === undefined || body === undefined || rest.length > 0) return undefined
      try {
        const decrypted = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: Buffer.from(iv, "base64url"), additionalData: additionalData(userId) },
          await importKey(),
          Buffer.from(body, "base64url"),
        )
        return new TextDecoder().decode(decrypted)
      } catch {
        return undefined
      }
    },
  }
}
