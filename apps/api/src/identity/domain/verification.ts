import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto"

export const CODE_LIFETIME_MS = 15 * 60 * 1000
export const MAX_CODE_ATTEMPTS = 5

export interface StoredVerification {
  readonly userId: string
  readonly tokenHash: string
  readonly codeHash: string
  // The user's password hash when the row was issued: only whoever set that password can verify (D9).
  readonly passwordHash: string
  readonly expiresAt: Date
  // Wrong codes tried against the current code.
  readonly attempts: number
}

// Only the SHA-256 of the token and of the code is stored (D19, D23).
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex")

export const generateVerificationToken = () => randomBytes(32).toString("base64url")

// Six digits, zero-padded, from a uniform random integer.
export const generateCode = () => randomInt(0, 1_000_000).toString().padStart(6, "0")

// Compares equal-length digests in constant time.
export const codeMatches = (code: string, codeHash: string) => {
  const given = Buffer.from(hashSecret(code), "hex")
  const stored = Buffer.from(codeHash, "hex")
  return given.length === stored.length && timingSafeEqual(given, stored)
}

export const isUsable = (verification: StoredVerification, now: Date) =>
  verification.attempts < MAX_CODE_ATTEMPTS && now.getTime() < verification.expiresAt.getTime()

export const verificationEmail = ({ to, code }: { readonly to: string; readonly code: string }) => ({
  to,
  subject: "Your Harness verification code",
  text: [
    `Your Harness verification code is ${code}.`,
    "",
    "It is valid for 15 minutes.",
    "",
    "If you did not sign up, ignore this email.",
  ].join("\n"),
})
