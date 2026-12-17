import { z } from "@hono/zod-openapi"

import type { DocsAccess } from "../app"
import type { MailTemplate } from "./mailer"
import { MailjetTemplateIds } from "./mailjet-template-ids"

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

// FCM service-account values (D35): secrets, read from env only.
export interface FcmConfig {
  readonly projectId: string
  readonly clientEmail: string
  readonly privateKey: string
}

export type PushConfig =
  | { readonly mode: "disabled"; readonly missing: readonly string[] }
  | { readonly mode: "fcm"; readonly fcm: FcmConfig }

export type MailerConfig =
  | { readonly mode: "console" }
  | { readonly mode: "mailjet"; readonly mailjet: MailjetConfig }

const NonEmpty = z.string().min(1)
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
  return { ...credentials, from: from.data, templateIds: MailjetTemplateIds }
}

// Only an explicit "development" (D23) skips Mailjet and reads no mail variable; anything else fails fast without the Mailjet settings.
export const parseMailerConfig = (env: Record<string, string | undefined>): MailerConfig => {
  if (env["NODE_ENV"] === "development") return { mode: "console" }
  return { mode: "mailjet", mailjet: parseMailjetConfig(env) }
}

const DocsPassword = z.string().min(16)

// Docs are open in development, behind DOCS_PASSWORD elsewhere, and off when no password is set.
export const parseDocsAccess = (env: Record<string, string | undefined>): DocsAccess => {
  if (env["NODE_ENV"] === "development") return { mode: "open" }
  const value = env["DOCS_PASSWORD"]
  if (value === undefined || value === "") return { mode: "off" }
  const password = DocsPassword.safeParse(value)
  if (!password.success) throw invalid("DOCS_PASSWORD", "at least 16 characters")
  return { mode: "password", password: password.data }
}

export interface R2Config {
  readonly accountId: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly bucket: string
  readonly publicBaseUrl: string
}

export type AvatarStorageConfig =
  | { readonly mode: "unavailable" }
  | { readonly mode: "r2"; readonly r2: R2Config }

const PublicBaseUrl = z
  .url({ protocol: /^https?$/ })
  .transform((value) => value.replace(/\/+$/, ""))

const R2Variables = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "AVATAR_PUBLIC_BASE_URL"] as const

// Photo storage (D30). Outside development every R2 variable is required and startup fails fast, naming the variable.
// In development none set means "unavailable" (only the photo routes answer 503); a partial set fails fast too.
export const parseAvatarStorageConfig = (env: Record<string, string | undefined>): AvatarStorageConfig => {
  const isSet = (name: (typeof R2Variables)[number]) => env[name] !== undefined && env[name] !== ""
  if (env["NODE_ENV"] === "development" && !R2Variables.some(isSet)) return { mode: "unavailable" }
  const accountId = NonEmpty.safeParse(env["R2_ACCOUNT_ID"])
  if (!accountId.success) throw invalid("R2_ACCOUNT_ID", "the Cloudflare account id")
  const accessKeyId = NonEmpty.safeParse(env["R2_ACCESS_KEY_ID"])
  if (!accessKeyId.success) throw invalid("R2_ACCESS_KEY_ID", "the R2 access key id")
  const secretAccessKey = NonEmpty.safeParse(env["R2_SECRET_ACCESS_KEY"])
  if (!secretAccessKey.success) throw invalid("R2_SECRET_ACCESS_KEY", "the R2 secret access key")
  const bucket = NonEmpty.safeParse(env["R2_BUCKET"])
  if (!bucket.success) throw invalid("R2_BUCKET", "the R2 bucket name")
  const publicBaseUrl = PublicBaseUrl.safeParse(env["AVATAR_PUBLIC_BASE_URL"])
  if (!publicBaseUrl.success) throw invalid("AVATAR_PUBLIC_BASE_URL", "an http(s) URL")
  return {
    mode: "r2",
    r2: {
      accountId: accountId.data,
      accessKeyId: accessKeyId.data,
      secretAccessKey: secretAccessKey.data,
      bucket: bucket.data,
      publicBaseUrl: publicBaseUrl.data,
    },
  }
}

// Public web origin the code emails link to (D29). Outside development it is required and startup fails fast;
// in development an unset value means the local web dev server.
export const parseAppBaseUrl = (env: Record<string, string | undefined>): string => {
  const value = env["APP_BASE_URL"]
  if (env["NODE_ENV"] === "development" && (value === undefined || value === "")) return "http://localhost:5173"
  const parsed = PublicBaseUrl.safeParse(value)
  if (!parsed.success) throw invalid("APP_BASE_URL", "an http(s) URL")
  return parsed.data
}

const FcmVariables = ["FCM_PROJECT_ID", "FCM_CLIENT_EMAIL", "FCM_PRIVATE_KEY"] as const

// Push (D35, AC29): all three secrets select the FCM sender, any missing one disables push in every environment.
// It is never a startup failure; the result names the missing variables, never a value.
// A value of spaces only counts as unset; a set value is kept as is (the PEM keeps its line breaks).
const FcmValue = z.string().refine((value) => value.trim() !== "")

export const parsePushConfig = (env: Record<string, string | undefined>): PushConfig => {
  const projectId = FcmValue.safeParse(env["FCM_PROJECT_ID"])
  const clientEmail = FcmValue.safeParse(env["FCM_CLIENT_EMAIL"])
  const privateKey = FcmValue.safeParse(env["FCM_PRIVATE_KEY"])
  if (projectId.success && clientEmail.success && privateKey.success) {
    return { mode: "fcm", fcm: { projectId: projectId.data, clientEmail: clientEmail.data, privateKey: privateKey.data } }
  }
  return { mode: "disabled", missing: FcmVariables.filter((name) => !FcmValue.safeParse(env[name]).success) }
}

// Strava (D9, D29, D33): the three values enable the integration, any missing or malformed one disables it in every
// environment. Never a startup failure; the result names the offending variables, never a value.
export type StravaConfig =
  | { readonly mode: "disabled"; readonly missing: readonly string[] }
  | {
      readonly mode: "strava"
      readonly clientId: string
      readonly clientSecret: string
      // Base64 of the 32-byte AES-GCM key that seals the stored tokens.
      readonly tokenKey: string
    }

const StravaVariables = ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "STRAVA_TOKEN_KEY"] as const

const StravaValue = z.string().refine((value) => value.trim() !== "")
// 32 bytes encode to 43 base64 characters and one padding sign.
const StravaTokenKey = z.string().regex(/^[A-Za-z0-9+/]{43}=$/)

export const parseStravaConfig = (env: Record<string, string | undefined>): StravaConfig => {
  const clientId = StravaValue.safeParse(env["STRAVA_CLIENT_ID"])
  const clientSecret = StravaValue.safeParse(env["STRAVA_CLIENT_SECRET"])
  const tokenKey = StravaTokenKey.safeParse(env["STRAVA_TOKEN_KEY"])
  if (clientId.success && clientSecret.success && tokenKey.success) {
    return { mode: "strava", clientId: clientId.data, clientSecret: clientSecret.data, tokenKey: tokenKey.data }
  }
  const valid: Record<(typeof StravaVariables)[number], boolean> = {
    STRAVA_CLIENT_ID: clientId.success,
    STRAVA_CLIENT_SECRET: clientSecret.success,
    STRAVA_TOKEN_KEY: tokenKey.success,
  }
  return { mode: "disabled", missing: StravaVariables.filter((name) => !valid[name]) }
}
