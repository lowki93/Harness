import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { createMiddleware } from "hono/factory"

import { SESSION_LIFETIME_SECONDS, type Auth, type AuthenticatedSession } from "./auth"

export const SESSION_COOKIE = "harness_session"

export interface SessionEnv {
  Variables: { session: AuthenticatedSession }
}

type CookieContext = Parameters<typeof setCookie>[0]

const cookieOptions = (cookieSecure: boolean) =>
  ({ path: "/", httpOnly: true, sameSite: "Strict", secure: cookieSecure }) as const

export const setSessionCookie = (context: CookieContext, token: string, cookieSecure: boolean) => {
  setCookie(context, SESSION_COOKIE, token, {
    ...cookieOptions(cookieSecure),
    maxAge: SESSION_LIFETIME_SECONDS,
  })
}

export const clearSessionCookie = (context: CookieContext, cookieSecure: boolean) => {
  deleteCookie(context, SESSION_COOKIE, cookieOptions(cookieSecure))
}

const bearerToken = (header: string | undefined) => {
  const match = header === undefined ? null : /^Bearer (\S+)$/i.exec(header)
  return match?.[1]
}

// Accepts the Bearer header (mobile) or the cookie (web), and renews the cookie when the session is touched.
export const sessionMiddleware = (auth: Auth, cookieSecure: boolean) =>
  createMiddleware<SessionEnv>(async (context, next) => {
    const token = bearerToken(context.req.header("authorization")) ?? getCookie(context, SESSION_COOKIE)
    const session = await auth.authenticate(token)
    if (typeof session === "string") {
      return context.json({ code: session }, 401)
    }
    if (session.renewed) setSessionCookie(context, session.token, cookieSecure)
    context.set("session", session)
    await next()
  })
