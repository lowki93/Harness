import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { sessionSecurity } from "./auth-routes"

// The current password is only a string of 1 to 128 characters: the sign-up rules must not leak here (D32).
export const ChangePasswordRequest = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(8).max(128),
  })
  .openapi("ChangePasswordRequest")

export const changePasswordRoute = createRoute({
  method: "post",
  path: "/v1/users/me/password",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: ChangePasswordRequest } } } },
  responses: {
    204: { description: "The password was changed and the other sessions were revoked" },
    400: errorContent("The current or the new password is invalid"),
    401: errorContent("There is no valid session"),
    403: errorContent("The current password is incorrect"),
    429: errorContent("Too many wrong current passwords for this user"),
  },
})
