import { CODE_LIFETIME_MS } from "./verification"

// The pending password reset of a User: only the hash of the token and of the code is stored (D15).
export interface StoredPasswordReset {
  readonly userId: string
  readonly tokenHash: string
  readonly codeHash: string
  readonly expiresAt: Date
  // Wrong codes tried against the current code.
  readonly attempts: number
}

// Plain text, no link: the code is typed into the app that asked for it (AC4).
export const passwordResetEmail = ({ to, code }: { readonly to: string; readonly code: string }) => ({
  to,
  subject: "Your Harness password reset code",
  text: [
    `Your Harness password reset code is ${code}.`,
    "",
    `It is valid for ${CODE_LIFETIME_MS / 60_000} minutes.`,
    "",
    "If you did not ask to reset your password, ignore this email.",
  ].join("\n"),
})
