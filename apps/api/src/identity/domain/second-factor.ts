import type { MailMessage } from "../../shared/mailer"

// A second-factor step lives 5 minutes from the password check (D15), whatever is done inside it.
export const SECOND_FACTOR_LIFETIME_MS = 5 * 60 * 1000

// The pending second factor of a log in: one row per User, only hashes and the WebAuthn challenge are stored (D25).
export interface StoredSecondFactorStep {
  readonly userId: string
  readonly tokenHash: string
  // The User's password hash when the step was issued: a password change kills the step (D27).
  readonly passwordHash: string
  // The challenge of the last passkey options call; null once taken or before any.
  readonly challenge: string | null
  readonly codeHash: string | null
  readonly handoffCodeHash: string | null
  readonly expiresAt: Date
  // Email codes tried against the current code.
  readonly attempts: number
}

// "2026-01-01 00:00 UTC": notices name the moment in UTC, whatever the reader's zone.
const formatUtc = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`

// The 6-digit code that stands in for the passkey (D20). It dies with the step, so at most 5 minutes.
export const secondFactorCodeEmail = ({ to, code }: { readonly to: string; readonly code: string }): MailMessage => ({
  to,
  template: "second-factor-code",
  variables: { code, expiresInMinutes: String(SECOND_FACTOR_LIFETIME_MS / 60_000) },
})

// Told to the User when the emailed code, not a passkey, opened a session (D13, D20).
export const backupCodeSignInEmail = ({
  to,
  deviceLabel,
  signedInAt,
}: {
  readonly to: string
  readonly deviceLabel: string | null
  readonly signedInAt: Date
}): MailMessage => ({
  to,
  template: "backup-code-sign-in",
  variables: { deviceLabel: deviceLabel ?? "Unknown device", signedInAt: formatUtc(signedInAt) },
})
