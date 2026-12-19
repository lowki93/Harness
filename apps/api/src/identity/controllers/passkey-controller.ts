import type { RouteHandler } from "@hono/zod-openapi"

import type { StoredPasskey } from "../domain/passkey"
import type {
  addPasskeyRoute,
  listPasskeysRoute,
  passkeyRegistrationOptionsRoute,
  removePasskeyRoute,
} from "../routes/passkey-routes"
import type { PasskeyService } from "../services/passkey-service"
import type { SessionEnv } from "./session-middleware"

const toItem = (passkey: StoredPasskey) => ({
  id: passkey.id,
  name: passkey.name,
  createdAt: passkey.createdAt.toISOString(),
  lastUsedAt: passkey.lastUsedAt === null ? null : passkey.lastUsedAt.toISOString(),
})

export const createPasskeyController = (passkeyService: PasskeyService) => {
  const list: RouteHandler<typeof listPasskeysRoute, SessionEnv> = async (context) => {
    const { passkeys, limit } = await passkeyService.list(context.get("session"))
    return context.json({ passkeys: passkeys.map(toItem), limit }, 200)
  }

  const registrationOptions: RouteHandler<typeof passkeyRegistrationOptionsRoute, SessionEnv> = async (context) => {
    const result = await passkeyService.registrationOptions({
      session: context.get("session"),
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_password":
          return context.json({ code: result.code }, 400)
        case "passkey_limit_reached":
          return context.json({ code: result.code }, 409)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.json(result.options, 200)
  }

  const add: RouteHandler<typeof addPasskeyRoute, SessionEnv> = async (context) => {
    const result = await passkeyService.register({ session: context.get("session"), ...context.req.valid("json") })
    if (!result.ok) {
      switch (result.code) {
        case "passkey_rejected":
        case "code_expired":
          return context.json({ code: result.code }, 400)
        case "passkey_limit_reached":
          return context.json({ code: result.code }, 409)
        default:
          return result satisfies never
      }
    }
    return context.json(toItem(result.passkey), 201)
  }

  const remove: RouteHandler<typeof removePasskeyRoute, SessionEnv> = async (context) => {
    const result = await passkeyService.remove({
      session: context.get("session"),
      passkeyId: context.req.valid("param").id,
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_password":
          return context.json({ code: result.code }, 400)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.body(null, 204)
  }

  return { list, registrationOptions, add, remove }
}
