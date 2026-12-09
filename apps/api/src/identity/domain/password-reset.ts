import type { MailMessage } from "../../shared/mailer"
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

// The link opens the code screen with the code in the fragment; no token (D13, D29).
export const passwordResetEmail = ({
  to,
  code,
  appBaseUrl,
}: {
  readonly to: string
  readonly code: string
  readonly appBaseUrl: string
}): MailMessage => ({
  to,
  template: "password-reset-code",
  variables: { code, expiresInMinutes: String(CODE_LIFETIME_MS / 60_000), link: `${appBaseUrl}/code-link/reset#${code}` },
})
