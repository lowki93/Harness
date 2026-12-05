import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"

import type { MailjetConfig } from "../../src/shared/config"
import type { TemplateMailMessage } from "../../src/shared/mailer"
import { createMailjetMailer } from "../../src/shared/mailjet-mailer"
import { createFakeMailjetClient, type FakeMailjetBehaviour } from "./fakes/fake-mailjet-client"

const config: MailjetConfig = {
  apiKey: "KEY-abc123",
  apiSecret: "SECRET-xyz789",
  from: { email: "no-reply@harness.app", name: "Harness" },
  templateIds: {
    "signup-code": 101,
    "password-reset-code": 102,
    "email-change-code": 103,
    "password-changed": 104,
    "email-changed": 105,
    "account-deleted": 106,
  },
}

const message: TemplateMailMessage = {
  to: "private@example.com",
  template: "signup-code",
  variables: { code: "123456", expiresInMinutes: "15" },
}

const setup = (behaviour: FakeMailjetBehaviour) => {
  const fake = createFakeMailjetClient(behaviour)
  return { ...fake, mailer: createMailjetMailer(config, { client: fake.client, timeoutMs: 50 }) }
}

let errors: ReturnType<typeof spyOn>
beforeEach(() => {
  errors = spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => errors.mockRestore())

describe("createMailjetMailer request", () => {
  test("posts one v3.1 send with the template id, sender, recipient and variables only", async () => {
    const { mailer, calls } = setup({ kind: "ok" })

    expect(await mailer.send(message)).toEqual({ ok: true })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.resource).toBe("send")
    expect(calls[0]?.version).toBe("v3.1")
    expect(calls[0]?.body).toEqual({
      Messages: [
        {
          From: { Email: "no-reply@harness.app", Name: "Harness" },
          To: [{ Email: "private@example.com" }],
          TemplateID: 101,
          TemplateLanguage: true,
          Variables: { code: "123456", expiresInMinutes: "15" },
        },
      ],
    })
  })

  test("uses the template id of the message's template", async () => {
    const { mailer, calls } = setup({ kind: "ok" })

    await mailer.send({ to: "a@example.com", template: "account-deleted", variables: { deletedAt: "2026-01-01 00:00 UTC" } })

    const sent = calls[0]?.body as { Messages: { TemplateID: number; Variables: unknown }[] }
    expect(sent.Messages[0]?.TemplateID).toBe(106)
    expect(sent.Messages[0]?.Variables).toEqual({ deletedAt: "2026-01-01 00:00 UTC" })
  })

  test("omits the sender name when the config has none", async () => {
    const fake = createFakeMailjetClient({ kind: "ok" })
    const mailer = createMailjetMailer({ ...config, from: { email: "no-reply@harness.app", name: "" } }, { client: fake.client })

    await mailer.send(message)

    const sent = fake.calls[0]?.body as { Messages: { From: unknown }[] }
    expect(sent.Messages[0]?.From).toEqual({ Email: "no-reply@harness.app" })
  })
})

describe("createMailjetMailer outcomes", () => {
  test.each([[400], [401], [403], [404]])("maps HTTP %d to rejected", async (status) => {
    const { mailer, calls } = setup({ kind: "http-error", status })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "rejected" })
    expect(calls).toHaveLength(1)
  })

  test("maps a Status error answer to rejected", async () => {
    const { mailer, calls } = setup({ kind: "status-error", errorCode: "mj-0013" })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "rejected" })
    expect(calls).toHaveLength(1)
  })

  test.each([[429], [500], [502], [503]])("maps HTTP %d to unreachable", async (status) => {
    const { mailer, calls } = setup({ kind: "http-error", status })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "unreachable" })
    expect(calls).toHaveLength(1)
  })

  test("maps a refused connection to unreachable", async () => {
    const { mailer } = setup({ kind: "network-error", code: "ECONNREFUSED" })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "unreachable" })
  })

  test("maps an SDK timeout to timeout", async () => {
    const { mailer } = setup({ kind: "network-error", code: "ECONNABORTED" })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "timeout" })
  })

  test("maps no answer within the timeout to timeout, without retrying", async () => {
    const { mailer, calls } = setup({ kind: "slow" })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "timeout" })
    expect(calls).toHaveLength(1)
  })

  test("never throws when the client throws synchronously", async () => {
    const mailer = createMailjetMailer(config, {
      client: {
        post: () => {
          throw new Error("boom")
        },
      },
    })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "unreachable" })
  })
})

describe("createMailjetMailer failure log", () => {
  const logged = () => errors.mock.calls.map((call: unknown[]) => String(call[0]))

  test("logs one mail_send_failed line with reason, status and error code", async () => {
    const { mailer } = setup({ kind: "http-error", status: 400, errorCode: "mj-0004" })

    await mailer.send(message)

    expect(logged()).toHaveLength(1)
    expect(JSON.parse(logged()[0] ?? "")).toMatchObject({
      message: "mail_send_failed",
      reason: "rejected",
      mailjet_status: "400",
      mailjet_error_code: "mj-0004",
    })
  })

  test("reads the error code of a Status error answer", async () => {
    const { mailer } = setup({ kind: "status-error", errorCode: "mj-0013" })

    await mailer.send(message)

    expect(JSON.parse(logged()[0] ?? "")).toMatchObject({ reason: "rejected", mailjet_status: "200", mailjet_error_code: "mj-0013" })
  })

  test("uses the network error code when there is no HTTP status", async () => {
    const { mailer } = setup({ kind: "network-error", code: "ECONNREFUSED" })

    await mailer.send(message)

    expect(JSON.parse(logged()[0] ?? "")).toMatchObject({ reason: "unreachable", mailjet_status: "none", mailjet_error_code: "ECONNREFUSED" })
  })

  test("logs a timeout line", async () => {
    const { mailer } = setup({ kind: "slow" })

    await mailer.send(message)

    expect(JSON.parse(logged()[0] ?? "")).toMatchObject({ reason: "timeout", mailjet_status: "none", mailjet_error_code: "none" })
  })

  test.each<FakeMailjetBehaviour>([
    { kind: "http-error", status: 400, errorCode: "mj-0004" },
    { kind: "status-error", errorCode: "mj-0013" },
    { kind: "network-error", code: "ECONNREFUSED" },
    { kind: "slow" },
  ])("never logs the recipient, code, variables, key or secret (%o)", async (behaviour) => {
    const { mailer } = setup(behaviour)

    await mailer.send(message)

    const output = logged().join("\n")
    for (const secretValue of ["private@example.com", "123456", "KEY-abc123", "SECRET-xyz789"]) {
      expect(output).not.toContain(secretValue)
    }
  })

  test("logs nothing on success", async () => {
    const { mailer } = setup({ kind: "ok" })

    await mailer.send(message)

    expect(logged()).toHaveLength(0)
  })
})
