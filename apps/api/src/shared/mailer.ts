export const MailTemplateVariables = {
  "signup-code": ["code", "expiresInMinutes", "link"],
  "password-reset-code": ["code", "expiresInMinutes", "link"],
  "email-change-code": ["code", "expiresInMinutes", "link"],
  "password-changed": ["changedAt"],
  "email-changed": ["changedAt"],
  "account-deleted": ["deletedAt"],
  "new-sign-in": ["deviceLabel", "signedInAt", "link"],
  "device-logged-out": ["deviceLabel", "actorDeviceLabel", "loggedOutAt", "link"],
  "second-factor-code": ["code", "expiresInMinutes"],
  "passkey-added": ["passkeyName", "addedAt"],
  "passkey-removed": ["passkeyName", "removedAt"],
  "backup-code-sign-in": ["deviceLabel", "signedInAt"],
} as const

export type MailTemplate = keyof typeof MailTemplateVariables

export const isMailTemplate = (key: string): key is MailTemplate => Object.hasOwn(MailTemplateVariables, key)

export const MailTemplates = Object.keys(MailTemplateVariables).filter(isMailTemplate)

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
