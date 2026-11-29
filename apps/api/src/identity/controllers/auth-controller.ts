import type { RouteHandler } from "@hono/zod-openapi"
import { getConnInfo } from "hono/bun"

import type { logInRoute, logOutRoute, signUpRoute } from "../routes/auth-routes"
import type { SessionService } from "../services/session-service"
import { UNKNOWN_SOURCE } from "../services/throttle"
import type { UserService } from "../services/user-service"
import { clearSessionCookie, setSessionCookie, type SessionEnv } from "./session-middleware"

export interface AuthControllerDependencies {
  readonly userService: UserService
  readonly sessionService: SessionService
  readonly cookieSecure: boolean
}

// The connection IP seen by Bun (D26). Without a Bun server (no env) the caller falls into the shared bucket.
const connectionSource = (context: Parameters<typeof getConnInfo>[0]) => {
  try {
    return getConnInfo(context).remote.address ?? UNKNOWN_SOURCE
  } catch {
    return UNKNOWN_SOURCE
  }
}

export const createAuthController = ({ userService, sessionService, cookieSecure }: AuthControllerDependencies) => {
  const signUp: RouteHandler<typeof signUpRoute, SessionEnv> = async (context) => {
    const result = await userService.signUp({ ...context.req.valid("json"), source: connectionSource(context) })
    if (!result.ok) return context.json({ code: result.code }, result.code === "email_taken" ? 409 : 429)
    setSessionCookie(context, result.token, cookieSecure)
    return context.json({ token: result.token, email: result.email }, 201)
  }

  const logIn: RouteHandler<typeof logInRoute, SessionEnv> = async (context) => {
    const result = await sessionService.logIn(context.req.valid("json"))
    if (!result.ok) return context.json({ code: result.code }, result.code === "unauthenticated" ? 401 : 429)
    setSessionCookie(context, result.token, cookieSecure)
    return context.json({ token: result.token, email: result.email }, 200)
  }

  const logOut: RouteHandler<typeof logOutRoute, SessionEnv> = async (context) => {
    await sessionService.logOut(context.get("session"))
    clearSessionCookie(context, cookieSecure)
    return context.body(null, 204)
  }

  return { signUp, logIn, logOut }
}
