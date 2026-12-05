import { z } from "@hono/zod-openapi"

import type { MailTemplate } from "./mailer"

const DatabaseUrl = z.url({ protocol: /^postgres(ql)?$/ })
const CookieSecure = z
  .enum(["true", "false"])
  .default("true")
  .transform((value) => value === "true")

// Optional build/deploy revision (git hash or image tag); an empty value counts as unset.
const ServiceRevision = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === "" ? "dev" : value))

// NODE_ENV names the environment in every log line; an empty value counts as unset.
const Environment = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === "" ? "development" : value))

export const parseConfig = (env: Record<string, string | undefined>) => {
  const database = DatabaseUrl.safeParse(env["DATABASE_URL"])
  if (!database.success) {
    throw new Error(
      "DATABASE_URL is missing or invalid: expected a postgres:// connection URL (see the README)",
    )
  }
  const cookieSecure = CookieSecure.safeParse(env["COOKIE_SECURE"])
  if (!cookieSecure.success) {
    throw new Error('COOKIE_SECURE is invalid: expected "true" or "false" (see the README)')
  }
  return {
    databaseUrl: database.data,
    cookieSecure: cookieSecure.data,
    serviceRevision: ServiceRevision.parse(env["SERVICE_REVISION"]),
    environment: Environment.parse(env["NODE_ENV"]),
  }
}

export interface MailjetConfig {
  readonly apiKey: string
  readonly apiSecret: string
  readonly from: { readonly email: string; readonly name: string }
  readonly templateIds: Readonly<Record<MailTemplate, number>>
}

export type MailerConfig =
  | { readonly mode: "console" }
  | { readonly mode: "mailjet"; readonly mailjet: MailjetConfig }

const NonEmpty = z.string().min(1)
const TemplateId = z.string().regex(/^[1-9][0-9]*$/).transform(Number).pipe(z.number().int().positive())
const DefaultSenderName = "Harness"
// A bare address or a blank name is sent as Harness; "Name <address>" keeps its name.
const MailFrom = z
  .string()
  .regex(/^(?:[^<>\s@]+@[^<>\s@]+|[^<>]+<[^<>\s@]+@[^<>\s@]+>)$/)
  .transform((value) => {
    const named = /^([^<>]+)<([^<>]+)>$/.exec(value)
    return named === null ? { email: value, name: DefaultSenderName } : { email: (named[2] ?? "").trim(), name: (named[1] ?? "").trim() || DefaultSenderName }
  })

// Messages never include a value: the secret must not reach a log.
const invalid = (name: string, expected: string) =>
  new Error(`${name} is missing or invalid: expected ${expected} (see the README)`)

export const parseMailjetCredentials = (env: Record<string, string | undefined>) => {
  const apiKey = NonEmpty.safeParse(env["MAILJET_API_KEY"])
  if (!apiKey.success) throw invalid("MAILJET_API_KEY", "the Mailjet API key")
  const apiSecret = NonEmpty.safeParse(env["MAILJET_API_SECRET"])
  if (!apiSecret.success) throw invalid("MAILJET_API_SECRET", "the Mailjet API secret")
  return { apiKey: apiKey.data, apiSecret: apiSecret.data }
}

export const parseMailjetConfig = (env: Record<string, string | undefined>): MailjetConfig => {
  const credentials = parseMailjetCredentials(env)
  const from = MailFrom.safeParse(env["MAIL_FROM"])
  if (!from.success) throw invalid("MAIL_FROM", '"address" or "Name <address>"')
  const templateId = (name: string) => {
    const id = TemplateId.safeParse(env[name])
    if (!id.success) throw invalid(name, "an integer greater than 0")
    return id.data
  }
  const templateIds = {
    "signup-code": templateId("MAILJET_TEMPLATE_SIGNUP_CODE"),
    "password-reset-code": templateId("MAILJET_TEMPLATE_PASSWORD_RESET_CODE"),
    "email-change-code": templateId("MAILJET_TEMPLATE_EMAIL_CHANGE_CODE"),
    "password-changed": templateId("MAILJET_TEMPLATE_PASSWORD_CHANGED"),
    "email-changed": templateId("MAILJET_TEMPLATE_EMAIL_CHANGED"),
    "account-deleted": templateId("MAILJET_TEMPLATE_ACCOUNT_DELETED"),
  } satisfies Record<MailTemplate, number>
  return { ...credentials, from: from.data, templateIds }
}

// Only an explicit "development" (D23) skips Mailjet and reads no mail variable; anything else fails fast without the Mailjet settings.
export const parseMailerConfig = (env: Record<string, string | undefined>): MailerConfig => {
  if (env["NODE_ENV"] === "development") return { mode: "console" }
  return { mode: "mailjet", mailjet: parseMailjetConfig(env) }
}
