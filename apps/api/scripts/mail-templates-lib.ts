import path from "node:path"

import type { MailjetConfig } from "../src/shared/config"
import { MailTemplateVariables, MailTemplates, type MailTemplate } from "../src/shared/mailer"

// The slice of node-mailjet used by the template commands; tests inject a fake.
export interface TemplateRequest {
  readonly id: (id: number) => TemplateRequest
  readonly action: (action: string) => TemplateRequest
  readonly request: (
    body?: Record<string, unknown>,
    params?: Record<string, unknown>,
  ) => Promise<{ readonly response: { readonly status: number }; readonly body: unknown }>
}

export interface TemplateClient {
  readonly get: (resource: string, options?: { readonly version: `v${number}` | `v${number}.${number}` }) => TemplateRequest
  readonly post: (resource: string, options?: { readonly version: `v${number}` | `v${number}.${number}` }) => TemplateRequest
}

export interface TemplateContent {
  readonly key: MailTemplate
  readonly subject: string
  readonly html: string
  readonly text: string
}

export type PushResult = { readonly name: string; readonly id: number } | { readonly name: string; readonly error: string }
export type CheckResult =
  | { readonly template: MailTemplate; readonly ok: true }
  | { readonly template: MailTemplate; readonly ok: false; readonly error: string }

const TemplatesDir = path.resolve(import.meta.dir, "../mail-templates")

export const templateName = (key: MailTemplate) => `harness-${key}`

export const loadTemplateContents = async (dir: string = TemplatesDir): Promise<TemplateContent[]> =>
  Promise.all(
    MailTemplates.map(async (key) => ({
      key,
      subject: (await Bun.file(path.join(dir, key, "subject.txt")).text()).trim(),
      html: await Bun.file(path.join(dir, key, "body.html")).text(),
      text: await Bun.file(path.join(dir, key, "body.txt")).text(),
    })),
  )

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const dataOf = (body: unknown): unknown[] => {
  const data = isRecord(body) ? body["Data"] : undefined
  return Array.isArray(data) ? data : []
}

// Only the HTTP status: the SDK's own message may carry request data.
const describeError = (error: unknown): string => {
  const status = isRecord(error) ? error["statusCode"] : undefined
  return typeof status === "number" ? `HTTP ${status}` : "request failed"
}

const findTemplateIds = async (client: TemplateClient): Promise<Map<string, number>> => {
  // shortcut: unverified that GET template can filter by Name; list the user's templates (Limit 1000) and match Name exactly.
  const { body } = await client.get("template").request({}, { OwnerType: "user", Limit: 1000 })
  const ids = new Map<string, number>()
  for (const item of dataOf(body)) {
    if (isRecord(item) && typeof item["Name"] === "string" && typeof item["ID"] === "number") ids.set(item["Name"], item["ID"])
  }
  return ids
}

const createTemplate = async (client: TemplateClient, name: string): Promise<number> => {
  const { body } = await client.post("template").request({
    Name: name,
    // shortcut: EditMode 2 = HTML code editor per the Mailjet template docs; unverified until the first real push.
    EditMode: 2,
    OwnerType: "user",
    Locale: "en_US",
    Purposes: ["transactional"],
    IsTextPartGenerationEnabled: false,
  })
  const created = dataOf(body)[0]
  const id = isRecord(created) ? created["ID"] : undefined
  if (typeof id !== "number") throw new Error("Mailjet did not return the created template id")
  return id
}

export const pushTemplates = async (client: TemplateClient, templates: readonly TemplateContent[]): Promise<PushResult[]> => {
  let existing: Map<string, number>
  try {
    existing = await findTemplateIds(client)
  } catch (error) {
    return templates.map((template) => ({ name: templateName(template.key), error: describeError(error) }))
  }
  const results: PushResult[] = []
  for (const template of templates) {
    const name = templateName(template.key)
    try {
      const id = existing.get(name) ?? (await createTemplate(client, name))
      await client.post("template").id(id).action("detailcontent").request({
        Headers: { Subject: template.subject },
        "Html-part": template.html,
        "Text-part": template.text,
      })
      results.push({ name, id })
    } catch (error) {
      results.push({ name, error: describeError(error) })
    }
  }
  return results
}

const SampleValues = {
  code: "123456",
  expiresInMinutes: "15",
  link: "https://harness.example.com/code-link/verify#123456",
  changedAt: "2026-01-01 00:00 UTC",
  deletedAt: "2026-01-01 00:00 UTC",
  deviceLabel: "Chrome on macOS",
  actorDeviceLabel: "Safari on iPhone",
  signedInAt: "2026-01-01 00:00 UTC",
  loggedOutAt: "2026-01-01 00:00 UTC",
  passkeyName: "Chrome on macOS",
  addedAt: "2026-01-01 00:00 UTC",
  removedAt: "2026-01-01 00:00 UTC",
} as const

const messageErrorOf = (message: unknown): string | undefined => {
  if (!isRecord(message) || message["Status"] === "success") return undefined
  const errors = message["Errors"]
  const first = Array.isArray(errors) ? errors[0] : undefined
  if (!isRecord(first)) return "not accepted"
  return [first["ErrorCode"], first["ErrorMessage"]].filter((part) => typeof part === "string").join(": ") || "not accepted"
}

export const checkTemplates = async (client: TemplateClient, config: MailjetConfig): Promise<CheckResult[]> => {
  const to = config.from.email
  const messages = MailTemplates.map((key) => ({
    From: { Email: config.from.email, Name: config.from.name },
    To: [{ Email: to }],
    TemplateID: config.templateIds[key],
    TemplateLanguage: true,
    Variables: Object.fromEntries(MailTemplateVariables[key].map((variable) => [variable, SampleValues[variable]])),
  }))
  const toResults = (body: unknown) => {
    const answers = isRecord(body) && Array.isArray(body["Messages"]) ? body["Messages"] : []
    return MailTemplates.map((template, index): CheckResult => {
      const answer: unknown = answers[index]
      const error = answer === undefined ? "no answer from Mailjet" : messageErrorOf(answer)
      return error === undefined ? { template, ok: true } : { template, ok: false, error }
    })
  }
  try {
    const { body } = await client.post("send", { version: "v3.1" }).request({ SandboxMode: true, Messages: messages })
    return toResults(body)
  } catch (error) {
    // Mailjet answers 400 for a batch holding an invalid message, with the per-message result in the body.
    const data = isRecord(error) && isRecord(error["response"]) ? error["response"]["data"] : undefined
    if (isRecord(data) && Array.isArray(data["Messages"])) return toResults(data)
    return MailTemplates.map((template): CheckResult => ({ template, ok: false, error: describeError(error) }))
  }
}
