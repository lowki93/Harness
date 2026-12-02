import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { Mailer } from "../../src/shared/mailer"

// A message as observed by the receiving side (the fake's record, or Mailpit's HTTP API).
export interface ReceivedMessage {
  readonly from: string
  readonly to: string
  readonly subject: string
  readonly text: string
}

export interface MailerHarness {
  readonly mailer: Mailer
  // Resolves the message delivered to this recipient, or undefined when none arrived.
  readonly receive: (recipient: string) => Promise<ReceivedMessage | undefined>
  // The From address the mailer is configured with.
  readonly from: string
}

// Every test mails its own unique recipient, so a shared inbox needs no cleanup.
const uniqueRecipient = () => `${randomUUID()}@example.com`

export const describeMailerContract = (name: string, createHarness: () => MailerHarness) => {
  describe(`${name} Mailer`, () => {
    test("reports a successful send", async () => {
      const { mailer } = createHarness()

      const result = await mailer.send({ to: uniqueRecipient(), subject: "Hello", text: "Body" })

      expect(result).toEqual({ ok: true })
    })

    test("delivers the message to the recipient with the configured From", async () => {
      const { mailer, receive, from } = createHarness()
      const to = uniqueRecipient()

      await mailer.send({ to, subject: "Verify your email", text: "Your code is 123456" })
      const message = await receive(to)

      expect(message).toEqual({
        from,
        to,
        subject: "Verify your email",
        text: "Your code is 123456",
      })
    })

    test("delivers each message to its own recipient", async () => {
      const { mailer, receive } = createHarness()
      const first = uniqueRecipient()
      const second = uniqueRecipient()

      await mailer.send({ to: first, subject: "First", text: "one" })
      await mailer.send({ to: second, subject: "Second", text: "two" })

      expect((await receive(first))?.subject).toBe("First")
      expect((await receive(second))?.subject).toBe("Second")
    })
  })
}
