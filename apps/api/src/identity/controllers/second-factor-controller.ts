import type { RouteHandler } from "@hono/zod-openapi"

import { deviceLabel } from "../domain/device-label"
import type {
  secondFactorEmailCodeRoute,
  secondFactorEmailCodeVerifyRoute,
  secondFactorHandoffRoute,
  secondFactorPasskeyOptionsRoute,
  secondFactorPasskeyRoute,
} from "../routes/second-factor-routes"
import type { SecondFactorService } from "../services/second-factor-service"
import { setSessionCookie, type SessionEnv } from "./session-middleware"

export const createSecondFactorController = (secondFactorService: SecondFactorService, cookieSecure: boolean) => {
  const passkeyOptions: RouteHandler<typeof secondFactorPasskeyOptionsRoute, SessionEnv> = async (context) => {
    const result = await secondFactorService.passkeyOptions(context.req.valid("json"))
    if (!result.ok) return context.json({ code: result.code }, 400)
    return context.json(result.options, 200)
  }

  const passkey: RouteHandler<typeof secondFactorPasskeyRoute, SessionEnv> = async (context) => {
    const result = await secondFactorService.passkey({
      ...context.req.valid("json"),
      deviceLabel: deviceLabel(context.req.valid("header")["user-agent"]),
    })
    if (!result.ok) {
      switch (result.code) {
        case "passkey_rejected":
        case "code_expired":
          return context.json({ code: result.code }, 400)
        default:
          return result satisfies never
      }
    }
    switch (result.status) {
      case "handoff":
        return context.json({ handoffCode: result.handoffCode }, 200)
      case "signed_in":
        setSessionCookie(context, result.token, cookieSecure)
        return context.json({ token: result.token, email: result.email }, 200)
      default:
        return result satisfies never
    }
  }

  const sendEmailCode: RouteHandler<typeof secondFactorEmailCodeRoute, SessionEnv> = async (context) => {
    const result = await secondFactorService.sendEmailCode(context.req.valid("json"))
    if (!result.ok) {
      switch (result.code) {
        case "code_expired":
          return context.json({ code: result.code }, 400)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.body(null, 204)
  }

  const verifyEmailCode: RouteHandler<typeof secondFactorEmailCodeVerifyRoute, SessionEnv> = async (context) => {
    const result = await secondFactorService.verifyEmailCode({
      ...context.req.valid("json"),
      deviceLabel: deviceLabel(context.req.valid("header")["user-agent"]),
    })
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_code":
        case "code_expired":
          return context.json({ code: result.code }, 400)
        default:
          return result satisfies never
      }
    }
    setSessionCookie(context, result.token, cookieSecure)
    return context.json({ token: result.token, email: result.email }, 200)
  }

  // The app holds a Bearer session: no cookie.
  const handoff: RouteHandler<typeof secondFactorHandoffRoute, SessionEnv> = async (context) => {
    const result = await secondFactorService.handoff({
      ...context.req.valid("json"),
      deviceLabel: deviceLabel(context.req.valid("header")["user-agent"]),
    })
    if (!result.ok) return context.json({ code: result.code }, 400)
    return context.json({ token: result.token, email: result.email }, 200)
  }

  return { passkeyOptions, passkey, sendEmailCode, verifyEmailCode, handoff }
}
