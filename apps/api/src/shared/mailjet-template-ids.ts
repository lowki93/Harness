import type { MailTemplate } from "./mailer"

// Ids of the templates pushed by `mail-templates:push`; change them here if a template is recreated.
export const MailjetTemplateIds = {
  "signup-code": 8596321,
  "password-reset-code": 8596322,
  "email-change-code": 8596323,
  "password-changed": 8596324,
  "email-changed": 8596325,
  "account-deleted": 8596326,
  // PLACEHOLDER ids (D31): the next two numbers in the sequence. Replace them with the real ids in a follow-up once
  // main has pushed the templates. Until then Mailjet refuses these sends; the notifications service logs it, never failing the action.
  "new-sign-in": 8596327,
  "device-logged-out": 8596328,
} as const satisfies Record<MailTemplate, number>
