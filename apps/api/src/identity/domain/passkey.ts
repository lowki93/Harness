import type { MailMessage } from "../../shared/mailer"

// D22: at most 10 passkeys per User.
export const MAX_PASSKEYS = 10
// A registration challenge lives as long as a code (D25).
export const REGISTRATION_LIFETIME_MS = 5 * 60 * 1000
export const PASSKEY_NAME_MAX_LENGTH = 64

// "2026-01-01 00:00 UTC": the notices name the moment in UTC, whatever the reader's zone.
const formatUtc = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`

export interface StoredPasskey {
  readonly id: string
  readonly userId: string
  // Base64url credential id the authenticator reports; unique across Users.
  readonly credentialId: string
  // Base64url COSE public key.
  readonly publicKey: string
  readonly counter: number
  readonly transports: readonly string[]
  readonly name: string
  readonly createdAt: Date
  readonly lastUsedAt: Date | null
}

// The registration challenge a User was last given (D25): one live row per User, single use.
export interface PendingRegistration {
  readonly userId: string
  readonly challenge: string
  readonly expiresAt: Date
}

// Security notices to the address in use (D13). No variable carries credential material.
export const passkeyAddedEmail = ({
  to,
  passkeyName,
  addedAt,
}: {
  readonly to: string
  readonly passkeyName: string
  readonly addedAt: Date
}): MailMessage => ({
  to,
  template: "passkey-added",
  variables: { passkeyName, addedAt: formatUtc(addedAt) },
})

export const passkeyRemovedEmail = ({
  to,
  passkeyName,
  removedAt,
}: {
  readonly to: string
  readonly passkeyName: string
  readonly removedAt: Date
}): MailMessage => ({
  to,
  template: "passkey-removed",
  variables: { passkeyName, removedAt: formatUtc(removedAt) },
})
