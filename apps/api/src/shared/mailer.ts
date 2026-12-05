export const MailTemplateVariables = {
  "signup-code": ["code", "expiresInMinutes"],
  "password-reset-code": ["code", "expiresInMinutes"],
  "email-change-code": ["code", "expiresInMinutes"],
  "password-changed": ["changedAt"],
  "email-changed": ["changedAt"],
  "account-deleted": ["deletedAt"],
} as const

export type MailTemplate = keyof typeof MailTemplateVariables

export type MailMessage = {
  [K in MailTemplate]: {
    readonly to: string
    readonly template: K
    readonly variables: Readonly<Record<(typeof MailTemplateVariables)[K][number], string>>
  }
}[MailTemplate]

export type MailFailureReason = "rejected" | "unreachable" | "timeout"

export type SendResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: MailFailureReason }

export interface Mailer {
  readonly send: (message: MailMessage) => Promise<SendResult>
}
