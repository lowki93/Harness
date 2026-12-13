import { describe, expect, spyOn, test } from "bun:test"

import { createConsoleMailer } from "../../src/shared/console-mailer"

describe("createConsoleMailer", () => {
  test("logs one line with the template and its variables, never the recipient, and reports ok", async () => {
    const logged = spyOn(console, "info").mockImplementation(() => {})

    const result = await createConsoleMailer().send({
      to: "ada@example.com",
      template: "signup-code",
      variables: { code: "123456", expiresInMinutes: "15", link: "https://harness.example.com/code-link/verify#123456" },
    })

    expect(result).toEqual({ ok: true })
    expect(logged).toHaveBeenCalledTimes(1)
    const line = String(logged.mock.calls[0]?.[0])
    expect(line).not.toContain("ada@example.com")
    expect(JSON.parse(line)).toMatchObject({
      message: "mail_logged",
      template: "signup-code",
      code: "123456",
      expiresInMinutes: "15",
      link: "https://harness.example.com/code-link/verify#123456",
    })
    logged.mockRestore()
  })

  test("a variable can never overwrite a base log key", async () => {
    const logged = spyOn(console, "info").mockImplementation(() => {})

    await createConsoleMailer().send({
      to: "ada@example.com",
      template: "password-changed",
      variables: { changedAt: "2026-01-01 00:00 UTC" },
    })

    expect(JSON.parse(String(logged.mock.calls[0]?.[0])).message).toBe("mail_logged")
    logged.mockRestore()
  })

  test("logs a notification email's variables like any template, never the recipient", async () => {
    const logged = spyOn(console, "info").mockImplementation(() => {})

    await createConsoleMailer().send({
      to: "ada@example.com",
      template: "new-sign-in",
      variables: { deviceLabel: "Chrome on macOS", signedInAt: "2026-01-01 00:00 UTC", link: "https://harness.example.com/notifications" },
    })

    const line = String(logged.mock.calls[0]?.[0])
    expect(line).not.toContain("ada@example.com")
    expect(JSON.parse(line)).toMatchObject({ template: "new-sign-in", signedInAt: "2026-01-01 00:00 UTC" })
    logged.mockRestore()
  })
})
