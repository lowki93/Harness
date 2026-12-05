import { CODE_LIFETIME_MS } from "./verification"

// "2026-01-01 00:00 UTC": the notices name the moment in UTC, whatever the reader's zone.
const formatUtc = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`

// Security notice to the address in use (D10, D20). It never carries a password.
export const passwordChangedEmail = ({ to, changedAt }: { readonly to: string; readonly changedAt: Date }) => ({
  to,
  subject: "Your Harness password was changed",
  text: [
    `The password of your Harness account was changed on ${formatUtc(changedAt)}.`,
    "",
    "If this wasn't you, someone else may have access to your account. Log in and change your password again.",
  ].join("\n"),
})

// Security notice to the deleted address (D7). It never carries the password.
export const userDeletedEmail = ({ to, deletedAt }: { readonly to: string; readonly deletedAt: Date }) => ({
  to,
  subject: "Your Harness account was deleted",
  text: [
    `Your Harness account was deleted on ${formatUtc(deletedAt)}.`,
    "",
    "If this wasn't you, someone else had access to your account. Contact support.",
  ].join("\n"),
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
export const emailChangeCodeEmail = ({ to, code }: { readonly to: string; readonly code: string }) => ({
  to,
  subject: "Your Harness verification code",
  text: [
    `Your Harness verification code is ${code}.`,
    "",
    `It is valid for ${CODE_LIFETIME_MS / 60_000} minutes.`,
    "",
    "If you did not ask to change your email, ignore this email.",
  ].join("\n"),
})

// Security notice to the old address once the change is confirmed (D10, D20). It never carries the new address.
export const emailChangedEmail = ({ to, changedAt }: { readonly to: string; readonly changedAt: Date }) => ({
  to,
  subject: "Your Harness email was changed",
  text: [
    `The email of your Harness account was changed on ${formatUtc(changedAt)}.`,
    "",
    "If this wasn't you, someone else may have access to your account. Contact support to recover it.",
  ].join("\n"),
})
