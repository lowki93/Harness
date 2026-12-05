import type { Mailer, MailMessage } from "../../../src/shared/mailer"

// A mailer that keeps every message, so a test reads the template and variables of the latest one (D22).
export const createRecordingMailer = () => {
  const sent: MailMessage[] = []
  const mailer: Mailer = {
    send: async (message) => {
      sent.push(message)
      return { ok: true }
    },
  }
  return { mailer, sent, sentTo: (recipient: string) => sent.filter((message) => message.to === recipient) }
}
