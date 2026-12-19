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
  // PLACEHOLDER ids (D32): the next numbers in the sequence. Replace them with the real ids in a follow-up once main has
  // pushed the templates (`mail-templates:push`). Until then Mailjet refuses these sends; every send is fire-and-forget and
  // logged, so a notice never fails the action.
  "second-factor-code": 8628239,
  "passkey-added": 8628240,
  "passkey-removed": 8628241,
  "backup-code-sign-in": 8628242,
} as const satisfies Record<MailTemplate, number>
