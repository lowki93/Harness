import nodemailer from "nodemailer"

import type { MailConfig } from "./config"
import { logError } from "./log"
import type { MailFailureReason, Mailer } from "./mailer"

const DefaultTimeoutMs = 10_000

const TlsOptions = {
  implicit: { secure: true },
  required: { secure: false, requireTLS: true },
  none: { secure: false, ignoreTLS: true },
} as const

const REJECTED_CODES = new Set(["EAUTH", "EENVELOPE", "EMESSAGE"])

const readField = (error: unknown, key: string) =>
  typeof error === "object" && error !== null ? Reflect.get(error, key) : undefined

const classify = (error: unknown): { reason: MailFailureReason; smtpCode: string | undefined } => {
  const code = readField(error, "code")
  const responseCode = readField(error, "responseCode")
  if (code === "ETIMEDOUT") return { reason: "timeout", smtpCode: undefined }
  if (typeof responseCode === "number") {
    return { reason: "rejected", smtpCode: String(responseCode) }
  }
  if (typeof code === "string" && REJECTED_CODES.has(code)) {
    return { reason: "rejected", smtpCode: undefined }
  }
  return { reason: "unreachable", smtpCode: undefined }
}

class DeadlineError extends Error {
  readonly code = "ETIMEDOUT"
}

export const createSmtpMailer = (
  config: MailConfig,
  options: { readonly timeoutMs?: number } = {},
): Mailer => {
  const timeoutMs = options.timeoutMs ?? DefaultTimeoutMs
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    ...TlsOptions[config.tls],
    ...(config.auth === undefined ? {} : { auth: config.auth }),
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  })

  return {
    send: async (message) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DeadlineError("deadline")), timeoutMs)
      })
      try {
        await Promise.race([
          transport.sendMail({
            from: config.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
          }),
          deadline,
        ])
        return { ok: true }
      } catch (error) {
        const { reason, smtpCode } = classify(error)
        // Never the raw error message: it can echo the recipient (D18).
        logError("mail_send_failed", reason, {
          reason,
          ...(smtpCode === undefined ? {} : { smtp_code: smtpCode }),
        })
        return { ok: false, reason }
      } finally {
        clearTimeout(timer)
        transport.close()
      }
    },
  }
}
