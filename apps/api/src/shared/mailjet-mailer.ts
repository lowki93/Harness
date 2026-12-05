import Mailjet from "node-mailjet"

import type { MailjetConfig } from "./config"
import { logError } from "./log"
import type { MailFailureReason, SendResult, TemplateMailMessage } from "./mailer"

// The slice of node-mailjet used here; tests inject a fake (the SDK cannot target a local server).
export interface MailjetClient {
  readonly post: (
    resource: string,
    options: { readonly version: `v${number}.${number}` },
  ) => {
    readonly request: (body: Record<string, unknown>) => Promise<{ readonly response: { readonly status: number }; readonly body: unknown }>
  }
}

export interface MailjetMailerOptions {
  readonly client?: MailjetClient
  readonly timeoutMs?: number
}

const DefaultTimeoutMs = 10_000
const TimeoutCodes = new Set(["ECONNABORTED", "ETIMEDOUT"])
const RejectedStatuses = new Set([400, 401, 403, 404])

interface Failure {
  readonly reason: MailFailureReason
  readonly status: string
  readonly errorCode: string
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

const failureFromError = (error: unknown): Failure => {
  const record = isRecord(error) ? error : {}
  const status = typeof record["statusCode"] === "number" ? record["statusCode"] : undefined
  const code = typeof record["code"] === "string" ? record["code"] : undefined
  const body = isRecord(record["response"]) ? record["response"]["data"] : undefined
  const errorCode = errorCodeOf(body) ?? code ?? "none"
  if (status === undefined) {
    return { reason: code !== undefined && TimeoutCodes.has(code) ? "timeout" : "unreachable", status: "none", errorCode }
  }
  const reason = RejectedStatuses.has(status) || (status >= 400 && status < 429) ? "rejected" : "unreachable"
  return { reason, status: String(status), errorCode }
}

const timeoutAfter = (ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ms)
  })
  return { promise, cancel: () => clearTimeout(timer) }
}

export const createMailjetMailer = (config: MailjetConfig, options: MailjetMailerOptions = {}) => {
  const timeoutMs = options.timeoutMs ?? DefaultTimeoutMs
  const client: MailjetClient =
    options.client ??
    new Mailjet({ apiKey: config.apiKey, apiSecret: config.apiSecret, options: { timeout: timeoutMs } })

  const attempt = async (message: TemplateMailMessage): Promise<Failure | undefined> => {
    const timer = timeoutAfter(timeoutMs)
    try {
      const request = client.post("send", { version: "v3.1" }).request({
        Messages: [
          {
            From: config.from.name === "" ? { Email: config.from.email } : { Email: config.from.email, Name: config.from.name },
            To: [{ Email: message.to }],
            TemplateID: config.templateIds[message.template],
            TemplateLanguage: true,
            Variables: message.variables,
          },
        ],
      })
      request.catch(() => {}) // a late rejection after the timeout must not be unhandled
      const result = await Promise.race([request, timer.promise])
      if (result === "timeout") return { reason: "timeout", status: "none", errorCode: "none" }
      if (isStatusError(result.body)) {
        return { reason: "rejected", status: String(result.response.status), errorCode: errorCodeOf(result.body) ?? "none" }
      }
      return undefined
    } catch (error) {
      return failureFromError(error)
    } finally {
      timer.cancel()
    }
  }

  return {
    send: async (message: TemplateMailMessage): Promise<SendResult> => {
      const failure = await attempt(message)
      if (failure === undefined) return { ok: true }
      // A fresh error: the SDK's own message and stack may carry request data.
      logError("mail_send_failed", new Error(failure.reason), {
        reason: failure.reason,
        mailjet_status: failure.status,
        mailjet_error_code: failure.errorCode,
      })
      return { ok: false, reason: failure.reason }
    },
  }
}
