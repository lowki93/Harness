import type { RouteHandler } from "@hono/zod-openapi"

import type {
  confirmPasswordResetRoute,
  logInRoute,
  logOutRoute,
  passwordResetRoute,
  resendVerificationRoute,
  signUpRoute,
  verifyRoute,
} from "../routes/auth-routes"
import { deviceLabel } from "../domain/device-label"
import type { ClientAddress } from "../../shared/client-address"
import type { PasswordResetService } from "../services/password-reset-service"
import type { SessionService } from "../services/session-service"
import type { VerificationService } from "../services/verification-service"
import type { UserService } from "../services/user-service"
import { clearSessionCookie, setSessionCookie, type SessionEnv } from "./session-middleware"

export interface AuthControllerDependencies {
  readonly userService: UserService
  readonly sessionService: SessionService
  readonly verification: VerificationService
  readonly passwordReset: PasswordResetService
  readonly cookieSecure: boolean
  readonly clientAddress: ClientAddress
}

export const createAuthController = ({
  userService,
  sessionService,
  verification,
  passwordReset,
  cookieSecure,
  clientAddress,
}: AuthControllerDependencies) => {
  const signUp: RouteHandler<typeof signUpRoute, SessionEnv> = async (context) => {
    const result = await userService.signUp({ ...context.req.valid("json"), source: clientAddress(context) })
    if (!result.ok) {
      // Exhaustive: a new service result code fails typecheck until it has a status.
      switch (result.code) {
        case "email_taken":
          return context.json({ code: result.code }, 409)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.json({ verificationToken: result.verificationToken, email: result.email }, 201)
  }

  const logIn: RouteHandler<typeof logInRoute, SessionEnv> = async (context) => {
    const result = await sessionService.logIn(context.req.valid("json"), deviceLabel(context.req.valid("header")["user-agent"]))
    if (!result.ok) {
      switch (result.code) {
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    switch (result.status) {
      case "verification_required":
        return context.json({ verificationToken: result.verificationToken, email: result.email }, 202)
      case "second_factor_required":
        return context.json({ secondFactorToken: result.secondFactorToken }, 202)
      case "signed_in":
        setSessionCookie(context, result.token, cookieSecure)
        return context.json({ token: result.token, email: result.email }, 200)
      default:
        return result satisfies never
    }
  }

  const verify: RouteHandler<typeof verifyRoute, SessionEnv> = async (context) => {
    const result = await sessionService.verify(context.req.valid("json"), deviceLabel(context.req.valid("header")["user-agent"]))
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_code":
        case "code_expired":
          return context.json({ code: result.code }, 400)
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        default:
          return result satisfies never
      }
    }
    setSessionCookie(context, result.token, cookieSecure)
    return context.json({ token: result.token, email: result.email }, 200)
  }

  const resendVerification: RouteHandler<typeof resendVerificationRoute, SessionEnv> = async (context) => {
    const result = await verification.resend(context.req.valid("json").verificationToken)
    if (!result.ok) {
      switch (result.code) {
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    return context.body(null, 204)
  }

  const logOut: RouteHandler<typeof logOutRoute, SessionEnv> = async (context) => {
    await sessionService.logOut(context.get("session"))
    clearSessionCookie(context, cookieSecure)
    return context.body(null, 204)
  }

  const requestPasswordReset: RouteHandler<typeof passwordResetRoute, SessionEnv> = async (context) => {
    const result = await passwordReset.request({
      email: context.req.valid("json").email,
      source: clientAddress(context),
    })
    if (!result.ok) return context.json({ code: result.code }, 429)
    return context.json({ resetToken: result.resetToken }, 202)
  }

  const confirmPasswordReset: RouteHandler<typeof confirmPasswordResetRoute, SessionEnv> = async (context) => {
    const result = await passwordReset.confirm({
      ...context.req.valid("json"),
      source: clientAddress(context),
      deviceLabel: deviceLabel(context.req.valid("header")["user-agent"]),
    })
    if (!result.ok) {
      switch (result.code) {
        case "incorrect_code":
        case "code_expired":
          return context.json({ code: result.code }, 400)
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        default:
          return result satisfies never
      }
    }
    // A User with passkeys gets no session from a reset (D27).
    if (result.status === "password_changed") return context.body(null, 204)
    setSessionCookie(context, result.token, cookieSecure)
    return context.json({ token: result.token, email: result.email }, 200)
  }

  return { signUp, logIn, verify, resendVerification, logOut, requestPasswordReset, confirmPasswordReset }
}
