import { describe, expect, test } from "bun:test"

import type { MailjetConfig } from "../src/shared/config"
import { MailTemplateVariables, MailTemplates } from "../src/shared/mailer"
import {
  checkTemplates,
  loadTemplateContents,
  pushTemplates,
  type TemplateClient,
  type TemplateContent,
} from "../scripts/mail-templates-lib"

interface Call {
  readonly method: "get" | "post"
  readonly resource: string
  readonly version: string | undefined
  readonly path: readonly (string | number)[]
  readonly body: unknown
  readonly params: unknown
}

interface FakeOptions {
  readonly existing?: readonly { readonly ID: number; readonly Name: string }[]
  readonly sendBody?: (call: Call) => unknown
  readonly failContentFor?: number
  readonly failSendWith?: unknown
  readonly failList?: boolean
}

// Fake of the node-mailjet request builder: records every call and answers like the Mailjet REST API.
const createFake = (options: FakeOptions = {}) => {
  const calls: Call[] = []
  let nextId = 900
  const builder = (method: "get" | "post", resource: string, version: string | undefined): ReturnType<TemplateClient["get"]> => {
    const path: (string | number)[] = []
    const self = {
      id: (id: number) => (path.push(id), self),
      action: (action: string) => (path.push(action), self),
      request: (body?: Record<string, unknown>, params?: Record<string, unknown>) => {
        const call: Call = { method, resource, version, path: [...path], body, params }
        calls.push(call)
        if (method === "get") {
          if (options.failList) return Promise.reject(new Error("secret request data"))
          return Promise.resolve({ response: { status: 200 }, body: { Data: options.existing ?? [] } })
        }
        if (resource === "send") {
          if (options.failSendWith !== undefined) return Promise.reject(options.failSendWith)
          return Promise.resolve({ response: { status: 200 }, body: options.sendBody?.(call) ?? { Messages: Array.from({ length: keys.length }, () => ({ Status: "success" })) } })
        }
        if (path.length === 0) {
          return Promise.resolve({ response: { status: 201 }, body: { Data: [{ ID: nextId++ }] } })
        }
        if (path[0] === options.failContentFor) {
          return Promise.reject(Object.assign(new Error("boom"), { statusCode: 400 }))
        }
        return Promise.resolve({ response: { status: 201 }, body: { Data: [{}] } })
      },
    }
    return self
  }
  const client: TemplateClient = {
    get: (resource, opts) => builder("get", resource, opts?.version),
    post: (resource, opts) => builder("post", resource, opts?.version),
  }
  return { client, calls }
}

const keys = MailTemplates
const contents: TemplateContent[] = keys.map((key) => ({
  key,
  subject: `subject of ${key}`,
  html: `<p>html of ${key}</p>`,
  text: `text of ${key}`,
}))

describe("mail-templates push", () => {
  test("creates a missing template then writes its full content", async () => {
    const { client, calls } = createFake()

    await pushTemplates(client, contents.slice(0, 1))

    const create = calls.find((call) => call.method === "post" && call.path.length === 0)
    expect(create?.resource).toBe("template")
    expect(create?.body).toMatchObject({
      Name: "harness-signup-code",
      OwnerType: "user",
      Locale: "en_US",
      Purposes: ["transactional"],
      IsTextPartGenerationEnabled: false,
    })
    const content = calls.find((call) => call.path[1] === "detailcontent")
    expect(content?.path).toEqual([900, "detailcontent"])
    expect(content?.body).toEqual({
      Headers: { Subject: "subject of signup-code" },
      "Html-part": "<p>html of signup-code</p>",
      "Text-part": "text of signup-code",
    })
  })

  test("updates only the content of a template that already has the name", async () => {
    const { client, calls } = createFake({ existing: [{ ID: 42, Name: "harness-signup-code" }] })

    const results = await pushTemplates(client, contents.slice(0, 1))

    expect(calls.filter((call) => call.method === "post").map((call) => call.path)).toEqual([[42, "detailcontent"]])
    expect(results).toEqual([{ name: "harness-signup-code", id: 42 }])
  })

  test("lists name and id for every template and never calls send", async () => {
    const { client, calls } = createFake({ existing: [{ ID: 7, Name: "harness-email-changed" }] })

    const results = await pushTemplates(client, contents)

    expect(results.map((result) => result.name)).toEqual(keys.map((key) => `harness-${key}`))
    expect(results.find((result) => result.name === "harness-email-changed")).toEqual({ name: "harness-email-changed", id: 7 })
    expect(results.every((result) => "id" in result)).toBe(true)
    expect(calls.some((call) => call.resource === "send")).toBe(false)
  })

  test("reports every template with the HTTP status when the template list fails, without the raw message", async () => {
    const { client } = createFake({ failList: true })

    const results = await pushTemplates(client, contents)

    expect(results).toHaveLength(keys.length)
    expect(results.every((result) => "error" in result && result.error === "request failed")).toBe(true)
  })

  test("reports a failed template and still pushes the others", async () => {
    const { client } = createFake({ failContentFor: 900 })

    const results = await pushTemplates(client, contents.slice(0, 2))

    expect(results[0]).toEqual({ name: "harness-signup-code", error: "HTTP 400" })
    expect(results[1]).toEqual({ name: "harness-password-reset-code", id: 901 })
  })
})

const config: MailjetConfig = {
  apiKey: "key",
  apiSecret: "secret",
  from: { email: "noreply@example.com", name: "Harness" },
  templateIds: {
    "signup-code": 1,
    "password-reset-code": 2,
    "email-change-code": 3,
    "password-changed": 4,
    "email-changed": 5,
    "account-deleted": 6,
    "new-sign-in": 7,
    "device-logged-out": 8,
    "second-factor-code": 9,
    "passkey-added": 10,
    "passkey-removed": 11,
    "backup-code-sign-in": 12,
  },
}

describe("mail-templates check", () => {
  test("sends every configured id in one sandbox v3.1 call to MAIL_FROM with sample variables", async () => {
    const { client, calls } = createFake()

    const results = await checkTemplates(client, config)

    expect(calls).toHaveLength(1)
    expect(calls[0]?.resource).toBe("send")
    expect(calls[0]?.version).toBe("v3.1")
    const body = calls[0]?.body
    expect(body).toHaveProperty("SandboxMode", true)
    const sentMessages: unknown = typeof body === "object" && body !== null && "Messages" in body ? body.Messages : []
    const messages: Record<string, unknown>[] = Array.isArray(sentMessages) ? sentMessages : []
    expect(messages).toHaveLength(keys.length)
    expect(messages[0]).toEqual({
      From: { Email: "noreply@example.com", Name: "Harness" },
      To: [{ Email: "noreply@example.com" }],
      TemplateID: 1,
      TemplateLanguage: true,
      Variables: { code: "123456", expiresInMinutes: "15", link: "https://harness.example.com/code-link/verify#123456" },
    })
    expect(messages[3]?.["Variables"]).toEqual({ changedAt: "2026-01-01 00:00 UTC" })
    expect(messages[5]?.["Variables"]).toEqual({ deletedAt: "2026-01-01 00:00 UTC" })
    expect(messages[6]?.["Variables"]).toEqual({
      deviceLabel: "Chrome on macOS",
      signedInAt: "2026-01-01 00:00 UTC",
      link: "https://harness.example.com/code-link/verify#123456",
    })
    expect(messages[7]?.["Variables"]).toEqual({
      deviceLabel: "Chrome on macOS",
      actorDeviceLabel: "Safari on iPhone",
      loggedOutAt: "2026-01-01 00:00 UTC",
      link: "https://harness.example.com/code-link/verify#123456",
    })
    expect(results.every((result) => result.ok)).toBe(true)
  })

  test("reports the Mailjet error of each rejected template", async () => {
    const { client } = createFake({
      sendBody: () => ({
        Messages: [
          { Status: "success" },
          { Status: "error", Errors: [{ ErrorCode: "mj-0004", ErrorMessage: "Template not found" }] },
          ...Array.from({ length: keys.length - 2 }, () => ({ Status: "success" })),
        ],
      }),
    })

    const results = await checkTemplates(client, config)

    expect(results[1]).toEqual({ template: "password-reset-code", ok: false, error: "mj-0004: Template not found" })
    expect(results.filter((result) => !result.ok)).toHaveLength(1)
  })

  test("reports the per-template errors of a 400 batch with one failed and seven accepted", async () => {
    const { client } = createFake({
      failSendWith: Object.assign(new Error("Unsuccessful"), {
        statusCode: 400,
        response: {
          data: {
            Messages: [
              { Status: "success" },
              { Status: "error", Errors: [{ ErrorCode: "mj-0004", ErrorMessage: "Template not found" }] },
              { Status: "success" },
              { Status: "success" },
              { Status: "success" },
              { Status: "success" },
              { Status: "success" },
              { Status: "success" },
            ],
          },
        },
      }),
    })

    const results = await checkTemplates(client, config)

    expect(results[1]).toEqual({ template: "password-reset-code", ok: false, error: "mj-0004: Template not found" })
    expect(results.filter((result) => result.ok)).toHaveLength(7)
  })

  test("reports every template as failed when the whole call fails", async () => {
    const { client } = createFake()
    const failing: TemplateClient = {
      get: client.get,
      post: () => {
        throw Object.assign(new Error("boom"), { statusCode: 401 })
      },
    }

    const results = await checkTemplates(failing, config)

    expect(results).toHaveLength(keys.length)
    expect(results.every((result) => !result.ok && result.error === "HTTP 401")).toBe(true)
  })
})

describe("template files", () => {
  test("loads subject, html and text for every template", async () => {
    const loaded = await loadTemplateContents()

    expect(loaded.map((template) => template.key)).toEqual(keys)
    for (const template of loaded) {
      expect(template.subject).not.toContain("\n")
      expect(template.subject.length).toBeGreaterThan(0)
      expect(template.html.length).toBeGreaterThan(0)
      expect(template.text.length).toBeGreaterThan(0)
    }
  })
})
