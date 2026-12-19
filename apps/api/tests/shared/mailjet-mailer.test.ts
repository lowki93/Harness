import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"

import type { MailjetConfig } from "../../src/shared/config"
import type { MailMessage } from "../../src/shared/mailer"
import { createMailjetMailer } from "../../src/shared/mailjet-mailer"
import { createFakeMailjetFetch, type FakeMailjetBehaviour } from "./fakes/fake-mailjet-client"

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
    "new-sign-in": 107,
    "device-logged-out": 108,
    "second-factor-code": 109,
    "passkey-added": 110,
    "passkey-removed": 111,
    "backup-code-sign-in": 112,
  },
}

const message: MailMessage = {
  to: "private@example.com",
  template: "signup-code",
  variables: { code: "123456", expiresInMinutes: "15", link: "https://harness.example.com/code-link/verify#123456" },
}

const setup = (behaviour: FakeMailjetBehaviour) => {
  const fake = createFakeMailjetFetch(behaviour)
  return { ...fake, mailer: createMailjetMailer(config, { fetch: fake.fetch, timeoutMs: 50 }) }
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
    expect(calls[0]?.url).toBe("https://api.mailjet.com/v3.1/send")
    expect(calls[0]?.method).toBe("POST")
    expect(calls[0]?.headers).toEqual({
      Authorization: `Basic ${btoa("KEY-abc123:SECRET-xyz789")}`,
      "Content-Type": "application/json",
    })
    expect(calls[0]?.body).toEqual({
      Messages: [
        {
          From: { Email: "no-reply@harness.app", Name: "Harness" },
          To: [{ Email: "private@example.com" }],
          TemplateID: 101,
          TemplateLanguage: true,
          Variables: { code: "123456", expiresInMinutes: "15", link: "https://harness.example.com/code-link/verify#123456" },
          TrackClicks: "disabled",
        },
      ],
    })
  })

  test("disables click tracking for every code email so the link is not rewritten", async () => {
    const { mailer, calls } = setup({ kind: "ok" })

    for (const template of ["signup-code", "password-reset-code", "email-change-code"] as const) {
      await mailer.send({ to: "a@example.com", template, variables: { code: "123456", expiresInMinutes: "15", link: "https://harness.example.com/code-link/x#123456" } })
    }

    for (const call of calls) {
      expect((call.body as { Messages: { TrackClicks?: string }[] }).Messages[0]?.TrackClicks).toBe("disabled")
    }
  })

  test("leaves click tracking untouched for the notice emails", async () => {
    const { mailer, calls } = setup({ kind: "ok" })

    await mailer.send({ to: "a@example.com", template: "password-changed", variables: { changedAt: "2026-01-01 00:00 UTC" } })

    expect((calls[0]?.body as { Messages: object[] }).Messages[0]).not.toHaveProperty("TrackClicks")
  })

  test("uses the template id of the message's template", async () => {
    const { mailer, calls } = setup({ kind: "ok" })

    await mailer.send({ to: "a@example.com", template: "account-deleted", variables: { deletedAt: "2026-01-01 00:00 UTC" } })

    const sent = calls[0]?.body as { Messages: { TemplateID: number; Variables: unknown }[] }
    expect(sent.Messages[0]?.TemplateID).toBe(106)
    expect(sent.Messages[0]?.Variables).toEqual({ deletedAt: "2026-01-01 00:00 UTC" })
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

  test("maps an aborted request to timeout", async () => {
    const { mailer } = setup({ kind: "network-error", code: "ETIMEDOUT" })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "timeout" })
  })

  test("maps no answer within the timeout to timeout, without retrying", async () => {
    const { mailer, calls } = setup({ kind: "slow" })

    expect(await mailer.send(message)).toEqual({ ok: false, reason: "timeout" })
    expect(calls).toHaveLength(1)
  })

  test("never throws when fetch throws synchronously", async () => {
    const mailer = createMailjetMailer(config, {
      fetch: (() => {
        throw new Error("boom")
      }) as unknown as typeof fetch,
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

  test("logs no failure on success", async () => {
    const { mailer } = setup({ kind: "ok" })

    await mailer.send(message)

    expect(logged()).toHaveLength(0)
  })
})

describe("createMailjetMailer success log", () => {
  let infos: ReturnType<typeof spyOn>
  beforeEach(() => {
    infos = spyOn(console, "info").mockImplementation(() => {})
  })
  afterEach(() => infos.mockRestore())
  const logged = () => infos.mock.calls.map((call: unknown[]) => String(call[0]))

  test("logs one mail_sent line with the template and the exact Mailjet message id and uuid", async () => {
    const { mailer } = setup({ kind: "ok" })

    await mailer.send(message)

    expect(logged()).toHaveLength(1)
    expect(JSON.parse(logged()[0] ?? "")).toMatchObject({
      message: "mail_sent",
      template: "signup-code",
      mailjet_message_id: "1152921510343571123",
      mailjet_message_uuid: "1ab23cd4-e567-8901-f234-56789abcdef0",
    })
  })

  test("never logs the recipient, code, variables, key or secret", async () => {
    const { mailer } = setup({ kind: "ok" })

    await mailer.send(message)

    const output = logged().join("\n")
    for (const secretValue of ["private@example.com", "123456", "KEY-abc123", "SECRET-xyz789"]) {
      expect(output).not.toContain(secretValue)
    }
  })

  test.each<FakeMailjetBehaviour>([
    { kind: "http-error", status: 400 },
    { kind: "status-error", errorCode: "mj-0013" },
    { kind: "network-error", code: "ECONNREFUSED" },
  ])("logs no mail_sent line when the send fails (%o)", async (behaviour) => {
    const { mailer } = setup(behaviour)

    await mailer.send(message)

    expect(logged()).toHaveLength(0)
  })
})
