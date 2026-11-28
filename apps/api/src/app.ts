import { swaggerUI } from "@hono/swagger-ui"
import { OpenAPIHono } from "@hono/zod-openapi"
import { HTTPException } from "hono/http-exception"

import { signUpRoute } from "./accounts"
import type { AccountStore } from "./account-store"
import { createAuth } from "./auth"
import { healthRoute } from "./health"
import { logError } from "./log"
import { meRoute } from "./me"
import {
  clearSessionCookie,
  sessionMiddleware,
  setSessionCookie,
  type SessionEnv,
} from "./session-middleware"
import { logInRoute, logOutRoute } from "./sessions"

export interface AppDependencies {
  readonly checkDatabase: () => Promise<void>
  readonly accountStore: AccountStore
  readonly now: () => Date
  readonly cookieSecure: boolean
}

export const openApiInfo = { openapi: "3.1.0", info: { title: "Harness API", version: "0.0.0" } } as const

export const createApp = ({ checkDatabase, accountStore, now, cookieSecure }: AppDependencies) => {
  const auth = createAuth({ store: accountStore, now })
  const app = new OpenAPIHono<SessionEnv>({
    // Validation failures answer with the uniform {code} body (D34).
    defaultHook: (result, context) => {
      if (!result.success) return context.json({ code: "invalid_input" as const }, 400)
      return undefined
    },
  })

  app.onError((error, context) => {
    // A body that is not JSON surfaces as a 400 HTTPException from the validator.
    if (error instanceof HTTPException && error.status === 400) {
      return context.json({ code: "invalid_input" as const }, 400)
    }
    logError("unhandled_error", error)
    return context.json({ code: "internal_error" }, 500)
  })

  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
  })
  app.openAPIRegistry.registerComponent("securitySchemes", "cookieAuth", {
    type: "apiKey",
    in: "cookie",
    name: "harness_session",
  })

  const requireSession = sessionMiddleware(auth, cookieSecure)
  app.use("/me", requireSession)
  app.use("/sessions/current", requireSession)

  app.openapi(healthRoute, async (context) => {
    try {
      await checkDatabase()
      return context.json({ status: "ok" as const, database: "ok" as const }, 200)
    } catch (error) {
      logError("health_database_check_failed", error)
      return context.json({ status: "degraded" as const, database: "unreachable" as const }, 503)
    }
  })

  app.openapi(signUpRoute, async (context) => {
    const result = await auth.signUp(context.req.valid("json"))
    if (result === "email_taken") return context.json({ code: "email_taken" as const }, 409)
    setSessionCookie(context, result.token, cookieSecure)
    return context.json(result, 201)
  })

  app.openapi(logInRoute, async (context) => {
    const result = await auth.logIn(context.req.valid("json"))
    if (result === "invalid_credentials") return context.json({ code: "unauthenticated" as const }, 401)
    setSessionCookie(context, result.token, cookieSecure)
    return context.json(result, 200)
  })

  app.openapi(logOutRoute, async (context) => {
    await auth.logOut(context.get("session"))
    clearSessionCookie(context, cookieSecure)
    return context.body(null, 204)
  })

  app.openapi(meRoute, (context) => context.json({ email: context.get("session").email }, 200))

  app.doc31("/openapi.json", openApiInfo)
  app.get("/docs", swaggerUI({ url: "/openapi.json" }))

  return app
}
