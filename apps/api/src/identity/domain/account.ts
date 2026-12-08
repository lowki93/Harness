import type { MailMessage } from "../../shared/mailer"
import { CODE_LIFETIME_MS } from "./verification"

// "2026-01-01 00:00 UTC": the notices name the moment in UTC, whatever the reader's zone.
const formatUtc = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`

// Security notice to the address in use (D10, D20). No variable carries a password.
export const passwordChangedEmail = ({ to, changedAt }: { readonly to: string; readonly changedAt: Date }): MailMessage => ({
  to,
  template: "password-changed",
  variables: { changedAt: formatUtc(changedAt) },
})

// Security notice to the deleted address (D7).
export const userDeletedEmail = ({ to, deletedAt }: { readonly to: string; readonly deletedAt: Date }): MailMessage => ({
  to,
  template: "account-deleted",
  variables: { deletedAt: formatUtc(deletedAt) },
})

// The pending email change of a User (D22): only the hash of the code is stored.
export interface StoredEmailChange {
  readonly userId: string
  readonly newEmail: string
  readonly codeHash: string
  readonly expiresAt: Date
  // Wrong codes tried against the current code.
  readonly attempts: number
}

// The code goes to the address to confirm, with the same mechanics as sign-up (D6).
export const emailChangeCodeEmail = ({
  to,
  code,
  appBaseUrl,
}: {
  readonly to: string
  readonly code: string
  readonly appBaseUrl: string
}): MailMessage => ({
  to,
  template: "email-change-code",
  variables: {
    code,
    expiresInMinutes: String(CODE_LIFETIME_MS / 60_000),
    link: `${appBaseUrl}/code-link/email-change#${code}`,
  },
})

// Security notice to the old address once the change is confirmed (D10, D20). No variable carries the new address.
export const emailChangedEmail = ({ to, changedAt }: { readonly to: string; readonly changedAt: Date }): MailMessage => ({
  to,
  template: "email-changed",
  variables: { changedAt: formatUtc(changedAt) },
})
