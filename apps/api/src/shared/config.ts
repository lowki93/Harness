import { z } from "@hono/zod-openapi"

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
  }
}

export type MailTls = "implicit" | "required" | "none"

export interface MailConfig {
  readonly host: string
  readonly port: number
  readonly from: string
  readonly auth: { readonly user: string; readonly pass: string } | undefined
  readonly tls: MailTls
}

// Dot-separated labels of letters, digits and inner hyphens (RFC 1123); no scheme, path, port or whitespace.
const Hostname = z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/)
const SmtpHost = z.union([Hostname, z.ipv4(), z.ipv6()])
const SmtpPort = z.coerce.number().int().min(1).max(65535)
// A bare address or "Name <address>"; nodemailer parses the display form.
const SmtpFrom = z.string().regex(/^(?:[^<>\s@]+@[^<>\s@]+|[^<>]+<[^<>\s@]+@[^<>\s@]+>)$/)

const LoopbackHosts = new Set(["localhost", "127.0.0.1", "::1"])

const deriveMailTls = (host: string, port: number): MailTls => {
  if (port === 465) return "implicit"
  return LoopbackHosts.has(host) ? "none" : "required"
}

const optional = (value: string | undefined) => (value === undefined || value === "" ? undefined : value)

export const parseMailConfig = (env: Record<string, string | undefined>): MailConfig => {
  const host = SmtpHost.safeParse(env["SMTP_HOST"])
  if (!host.success) {
    throw new Error("SMTP_HOST is missing or invalid: expected a host name or IP address (see the README)")
  }
  const port = SmtpPort.safeParse(env["SMTP_PORT"])
  if (!port.success) {
    throw new Error("SMTP_PORT is missing or invalid: expected an integer from 1 to 65535 (see the README)")
  }
  const from = SmtpFrom.safeParse(env["SMTP_FROM"])
  if (!from.success) {
    throw new Error('SMTP_FROM is missing or invalid: expected "address" or "Name <address>" (see the README)')
  }
  const user = optional(env["SMTP_USER"])
  const pass = optional(env["SMTP_PASSWORD"])
  if (user !== undefined && pass === undefined) {
    throw new Error("SMTP_PASSWORD is missing: SMTP_USER and SMTP_PASSWORD must be set together (see the README)")
  }
  if (pass !== undefined && user === undefined) {
    throw new Error("SMTP_USER is missing: SMTP_USER and SMTP_PASSWORD must be set together (see the README)")
  }
  return {
    host: host.data,
    port: port.data,
    from: from.data,
    auth: user !== undefined && pass !== undefined ? { user, pass } : undefined,
    tls: deriveMailTls(host.data, port.data),
  }
}
