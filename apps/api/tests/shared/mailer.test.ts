import { describe, test } from "bun:test"

import { parseMailConfig } from "../../src/shared/config"
import { createSmtpMailer } from "../../src/shared/smtp-mailer"
import { createInMemoryMailer } from "./fakes/in-memory-mailer"
import { describeMailerContract, type ReceivedMessage } from "./mailer-contract"

const fakeFrom = "Harness <no-reply@harness.local>"

describeMailerContract("in-memory", () => {
  const { mailer, receive } = createInMemoryMailer(fakeFrom)
  return { mailer, receive, from: fakeFrom }
})

// The SMTP suite sends real mail to Mailpit and reads it back over HTTP; `bun run test` skips it without MAILPIT_URL.
const mailpitUrl = process.env["MAILPIT_URL"]

interface MailpitAddress {
  readonly Name: string
  readonly Address: string
}
interface MailpitMessage {
  readonly From: MailpitAddress
  readonly To: readonly MailpitAddress[]
  readonly Subject: string
  readonly Text: string
}

const formatAddress = ({ Name, Address }: MailpitAddress) => (Name === "" ? Address : `${Name} <${Address}>`)

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))

// Bounded poll: Mailpit indexes a message shortly after the SMTP 250 reply.
const fetchFromMailpit = async (baseUrl: string, recipient: string): Promise<ReceivedMessage | undefined> => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const search = await fetch(`${baseUrl}/api/v1/search?query=${encodeURIComponent(`to:${recipient}`)}`)
    const { messages } = (await search.json()) as { messages: readonly { ID: string }[] }
    const [found] = messages
    if (found !== undefined) {
      const detail = await fetch(`${baseUrl}/api/v1/message/${found.ID}`)
      const message = (await detail.json()) as MailpitMessage
      return {
        from: formatAddress(message.From),
        to: message.To.map(formatAddress).join(", "),
        subject: message.Subject,
        // Mailpit's text part ends with a newline that the sent body does not have.
        text: message.Text.trimEnd(),
      }
    }
    await sleep(100)
  }
  return undefined
}

if (mailpitUrl === undefined) {
  describe.skip("SMTP Mailer", () => {
    test("needs MAILPIT_URL", () => {})
  })
} else {
  const config = parseMailConfig(process.env)
  describeMailerContract("SMTP", () => ({
    mailer: createSmtpMailer(config),
    receive: (recipient) => fetchFromMailpit(mailpitUrl, recipient),
    from: config.from,
  }))
}
