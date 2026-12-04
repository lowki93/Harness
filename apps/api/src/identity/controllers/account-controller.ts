import type { RouteHandler } from "@hono/zod-openapi"

import type { changePasswordRoute } from "../routes/account-routes"
import type { AccountService } from "../services/account-service"
import type { SessionEnv } from "./session-middleware"

export const createAccountController = (accountService: AccountService) => {
  const changePassword: RouteHandler<typeof changePasswordRoute, SessionEnv> = async (context) => {
    const result = await accountService.changePassword({
      session: context.get("session"),
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_password":
          return context.json({ code: result.code }, 403)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.body(null, 204)
  }

  return { changePassword }
}
