import type { MailjetConfig } from "./config"
import { logError, logInfo } from "./log"
import type { MailFailureReason, Mailer, MailMessage, MailTemplate, SendResult } from "./mailer"

export interface MailjetMailerOptions {
  // Injected by tests; defaults to the runtime's fetch (Bun and Workers).
  readonly fetch?: typeof fetch
  readonly timeoutMs?: number
}

const SendUrl = "https://api.mailjet.com/v3.1/send"
const DefaultTimeoutMs = 10_000
const CodeTemplates = new Set<MailTemplate>(["signup-code", "password-reset-code", "email-change-code"])
const TimeoutCodes = new Set(["ECONNABORTED", "ETIMEDOUT"])

interface Failure {
  readonly reason: MailFailureReason
  readonly status: string
  readonly errorCode: string
}

interface Sent {
  readonly messageId: string
  readonly messageUuid: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const errorCodeOf = (body: unknown): string | undefined => {
  if (!isRecord(body)) return undefined
  const messages = body["Messages"]
  const first = Array.isArray(messages) ? messages[0] : undefined
  const errors = isRecord(first) ? first["Errors"] : undefined
  const firstError = Array.isArray(errors) ? errors[0] : undefined
  const code = isRecord(firstError) ? firstError["ErrorCode"] : body["ErrorCode"]
  return typeof code === "string" ? code : undefined
}

const isStatusError = (body: unknown): boolean => {
  if (!isRecord(body) || !Array.isArray(body["Messages"])) return false
  const first: unknown = body["Messages"][0]
  return isRecord(first) && first["Status"] !== "success"
}

// Mailjet's MessageID is above 2^53, so it is read from the raw text: JSON.parse would round it.
const sentFrom = (text: string, body: unknown): Sent => {
  const messageId = /"MessageID"\s*:\s*(\d+)/.exec(text)?.[1] ?? "none"
  const messages = isRecord(body) ? body["Messages"] : undefined
  const first: unknown = Array.isArray(messages) ? messages[0] : undefined
  const to = isRecord(first) ? first["To"] : undefined
  const recipient: unknown = Array.isArray(to) ? to[0] : undefined
  const uuid = isRecord(recipient) ? recipient["MessageUUID"] : undefined
  return { messageId, messageUuid: typeof uuid === "string" ? uuid : "none" }
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const failureFromError = (error: unknown): Failure => {
  const record = isRecord(error) ? error : {}
  const name = typeof record["name"] === "string" ? record["name"] : undefined
  const code = typeof record["code"] === "string" ? record["code"] : undefined
  const isTimeout = name === "TimeoutError" || name === "AbortError" || (code !== undefined && TimeoutCodes.has(code))
  return { reason: isTimeout ? "timeout" : "unreachable", status: "none", errorCode: isTimeout ? "none" : (code ?? "none") }
}

const failureFromStatus = (status: number, body: unknown): Failure => ({
  // D14: 4xx other than 429 is a rejection; 429 and 5xx are retryable, so unreachable.
  reason: status >= 400 && status < 429 ? "rejected" : "unreachable",
  status: String(status),
  errorCode: errorCodeOf(body) ?? "none",
})

export const createMailjetMailer = (config: MailjetConfig, options: MailjetMailerOptions = {}): Mailer => {
  const timeoutMs = options.timeoutMs ?? DefaultTimeoutMs
  const authorization = `Basic ${btoa(`${config.apiKey}:${config.apiSecret}`)}`

  const attempt = async (message: MailMessage): Promise<{ readonly failure: Failure } | { readonly sent: Sent }> => {
    try {
      const doFetch = options.fetch ?? globalThis.fetch
      const response = await doFetch(SendUrl, {
        method: "POST",
        headers: { Authorization: authorization, "Content-Type": "application/json" },
        body: JSON.stringify({
          Messages: [
            {
              From: { Email: config.from.email, Name: config.from.name },
              To: [{ Email: message.to }],
              TemplateID: config.templateIds[message.template],
              TemplateLanguage: true,
              Variables: message.variables,
              // The code emails carry a link into the app: Mailjet must not rewrite it through a tracking redirect (D18).
              ...(CodeTemplates.has(message.template) ? { TrackClicks: "disabled" } : {}),
            },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      const text = await response.text().catch(() => "")
      const body = parseJson(text)
      if (!response.ok) return { failure: failureFromStatus(response.status, body) }
      if (isStatusError(body)) {
        return { failure: { reason: "rejected", status: String(response.status), errorCode: errorCodeOf(body) ?? "none" } }
      }
      return { sent: sentFrom(text, body) }
    } catch (error) {
      return { failure: failureFromError(error) }
    }
  }

  return {
    send: async (message: MailMessage): Promise<SendResult> => {
      const outcome = await attempt(message)
      if ("sent" in outcome) {
        // The ids find the message in Mailjet; the recipient stays out of the log.
        logInfo("mail_sent", {
          template: message.template,
          mailjet_message_id: outcome.sent.messageId,
          mailjet_message_uuid: outcome.sent.messageUuid,
        })
        return { ok: true }
      }
      const { failure } = outcome
      // A fresh error: the original error's message and stack may carry request data.
      logError("mail_send_failed", new Error(failure.reason), {
        reason: failure.reason,
        mailjet_status: failure.status,
        mailjet_error_code: failure.errorCode,
      })
      return { ok: false, reason: failure.reason }
    },
  }
}
