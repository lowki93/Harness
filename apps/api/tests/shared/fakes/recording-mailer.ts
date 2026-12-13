import type { Mailer, MailMessage } from "../../../src/shared/mailer"

// Notification emails (T2) are kept apart: `sent` and `sentTo` stay the identity emails, so the code and security-notice
// tests read the latest message without a sign-in or log-out notice in the way.
const isNotificationEmail = (message: MailMessage) => message.template === "new-sign-in" || message.template === "device-logged-out"

// A mailer that keeps every message, so a test reads the template and variables of the latest one (D22).
export const createRecordingMailer = () => {
  const sent: MailMessage[] = []
  const notificationEmails: MailMessage[] = []
  const mailer: Mailer = {
    send: async (message) => {
      if (isNotificationEmail(message)) notificationEmails.push(message)
      else sent.push(message)
      return { ok: true }
    },
  }
  return {
    mailer,
    sent,
    notificationEmails,
    sentTo: (recipient: string) => sent.filter((message) => message.to === recipient),
  }
}
