import type { Mailer } from "../../../src/shared/mailer"
import type { ReceivedMessage } from "../mailer-contract"

// Records every message and opens no connection; `from` stands in for the configured SMTP_FROM.
export const createInMemoryMailer = (from: string) => {
  const received: ReceivedMessage[] = []
  const mailer: Mailer = {
    send: async (message) => {
      received.push({ from, ...message })
      return { ok: true }
    },
  }
  return {
    mailer,
    receive: async (recipient: string) => received.find((message) => message.to === recipient),
  }
}
