import type { RouteHandler } from "@hono/zod-openapi"

import type { AvatarStorage } from "../../shared/avatar-storage"
import type {
  changeEmailRoute,
  changePasswordRoute,
  confirmEmailChangeRoute,
  deleteUserRoute,
  resendEmailChangeRoute,
} from "../routes/account-routes"
import type { AccountService } from "../services/account-service"
import { clearSessionCookie, type SessionEnv } from "./session-middleware"
import { toCurrentUserResponse } from "./user-controller"

export const createAccountController = ({
  accountService,
  cookieSecure,
  avatarStorage,
}: {
  readonly accountService: AccountService
  readonly cookieSecure: boolean
  readonly avatarStorage: AvatarStorage | undefined
}) => {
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

  const deleteUser: RouteHandler<typeof deleteUserRoute, SessionEnv> = async (context) => {
    const result = await accountService.deleteUser({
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
    clearSessionCookie(context, cookieSecure)
    return context.body(null, 204)
  }

  const changeEmail: RouteHandler<typeof changeEmailRoute, SessionEnv> = async (context) => {
    const result = await accountService.requestEmailChange({
      session: context.get("session"),
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "email_unchanged":
          return context.json({ code: result.code }, 400)
        case "incorrect_password":
          return context.json({ code: result.code }, 403)
        case "email_taken":
          return context.json({ code: result.code }, 409)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.body(null, 204)
  }

  const confirmEmailChange: RouteHandler<typeof confirmEmailChangeRoute, SessionEnv> = async (context) => {
    const result = await accountService.confirmEmailChange({
      session: context.get("session"),
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_code":
        case "code_expired":
          return context.json({ code: result.code }, 400)
        case "email_taken":
          return context.json({ code: result.code }, 409)
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        default:
          return result satisfies never
      }
    }
    return context.json(toCurrentUserResponse(result.profile, avatarStorage), 200)
  }

  const resendEmailChange: RouteHandler<typeof resendEmailChangeRoute, SessionEnv> = async (context) => {
    const result = await accountService.resendEmailChange(context.get("session"))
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

  return { changePassword, deleteUser, changeEmail, confirmEmailChange, resendEmailChange }
}
