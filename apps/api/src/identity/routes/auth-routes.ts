import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { normaliseEmail } from "../domain/email"

export const SessionResponse = z
  .object({ token: z.string(), email: z.string() })
  .openapi("SessionResponse")

export const SignUpRequest = z
  .object({
    email: z.string().overwrite(normaliseEmail).max(254).email(),
    password: z.string().min(8).max(128),
  })
  .openapi("SignUpRequest")

// Only a string of 1 to 128 characters: the sign-up rules must not leak at log in (D32).
export const LogInRequest = z
  .object({
    email: z.string().overwrite(normaliseEmail).min(1).max(254),
    password: z.string().min(1).max(128),
  })
  .openapi("LogInRequest")

export const sessionSecurity = [{ bearerAuth: [] }, { cookieAuth: [] }]

export const signUpRoute = createRoute({
  method: "post",
  path: "/v1/auth/sign-up",
  request: { body: { required: true, content: { "application/json": { schema: SignUpRequest } } } },
  responses: {
    201: {
      description: "The user was created and the caller is signed in",
      content: { "application/json": { schema: SessionResponse } },
    },
    400: errorContent("The email or the password is invalid"),
    409: errorContent("A user already exists with this email"),
    429: errorContent("Too many sign-ups from this connection"),
  },
})

export const logInRoute = createRoute({
  method: "post",
  path: "/v1/auth/log-in",
  request: { body: { required: true, content: { "application/json": { schema: LogInRequest } } } },
  responses: {
    200: {
      description: "The caller is signed in",
      content: { "application/json": { schema: SessionResponse } },
    },
    400: errorContent("The request body is invalid"),
    401: errorContent("The email or the password is wrong"),
    429: errorContent("Too many failed attempts for this email"),
  },
})

export const logOutRoute = createRoute({
  method: "post",
  path: "/v1/auth/log-out",
  security: sessionSecurity,
  responses: {
    204: { description: "The session was deleted and the cookie cleared" },
    401: errorContent("There is no valid session"),
  },
})
