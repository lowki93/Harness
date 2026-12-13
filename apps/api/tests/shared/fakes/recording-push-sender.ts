import type { PushData, PushResult, PushSender } from "../../../src/shared/push-sender"

export interface RecordedPush {
  readonly token: string
  readonly data: PushData
}

// A push sender that keeps every message and answers per token (default ok), so a service test reads who was pushed what.
export const createRecordingPushSender = (answers: Readonly<Record<string, PushResult>> = {}) => {
  const sent: RecordedPush[] = []
  const sender: PushSender = {
    enabled: true,
    send: async ({ token, data }) => {
      sent.push({ token, data })
      return answers[token] ?? { ok: true }
    },
  }
  return { sender, sent }
}
