import type { MailTemplate } from "./mailer"

// Ids of the templates pushed by `mail-templates:push`; change them here if a template is recreated.
export const MailjetTemplateIds = {
  "signup-code": 8596321,
  "password-reset-code": 8596322,
  "email-change-code": 8596323,
  "password-changed": 8596324,
  "email-changed": 8596325,
  "account-deleted": 8596326,
  "new-sign-in": 8628237,
  "device-logged-out": 8628238,
  "second-factor-code": 8651061,
  "passkey-added": 8651062,
  "passkey-removed": 8651063,
  "backup-code-sign-in": 8651064,
} as const satisfies Record<MailTemplate, number>
