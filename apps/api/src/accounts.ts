import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "./errors"
import { SessionResponse } from "./sessions"

export const SignUpRequest = z
  .object({
    email: z.string().trim().toLowerCase().max(254).email(),
    password: z.string().min(8).max(128),
  })
  .openapi("SignUpRequest")

export const signUpRoute = createRoute({
  method: "post",
  path: "/accounts",
  request: { body: { required: true, content: { "application/json": { schema: SignUpRequest } } } },
  responses: {
    201: {
      description: "The account was created and the caller is signed in",
      content: { "application/json": { schema: SessionResponse } },
    },
    400: errorContent("The email or the password is invalid"),
    409: errorContent("An account already exists with this email"),
    429: errorContent("Too many sign-ups from this connection"),
  },
})
