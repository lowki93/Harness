export interface MailMessage {
  readonly to: string
  readonly subject: string
  readonly text: string
}

export type MailFailureReason = "rejected" | "unreachable" | "timeout"

export type SendResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: MailFailureReason }

export interface Mailer {
  readonly send: (message: MailMessage) => Promise<SendResult>
}
