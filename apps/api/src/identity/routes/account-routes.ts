import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AccountTag } from "../../shared/openapi-tags"
import { normaliseEmail } from "../domain/email"
import { sessionSecurity } from "./auth-routes"
import { CurrentUserResponse } from "./user-routes"

// The current password is only a string of 1 to 128 characters: the sign-up rules must not leak here (D32).
export const ChangePasswordRequest = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(8).max(128),
  })
  .openapi("ChangePasswordRequest")

export const changePasswordRoute = createRoute({
  method: "post",
  tags: [AccountTag],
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

export const DeleteUserRequest = z
  .object({ currentPassword: z.string().min(1).max(128) })
  .openapi("DeleteUserRequest")

export const deleteUserRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/delete",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: DeleteUserRequest } } } },
  responses: {
    204: { description: "The user and everything attached was erased and the session cookie cleared" },
    400: errorContent("The current password is invalid"),
    401: errorContent("There is no valid session"),
    403: errorContent("The current password is incorrect"),
    429: errorContent("Too many wrong current passwords for this user"),
  },
})

export const ChangeEmailRequest = z
  .object({
    newEmail: z.string().overwrite(normaliseEmail).max(254).email(),
    currentPassword: z.string().min(1).max(128),
  })
  .openapi("ChangeEmailRequest")

// Trust boundary (D21): exactly six digits.
export const ConfirmEmailChangeRequest = z
  .object({ code: z.string().regex(/^\d{6}$/) })
  .openapi("ConfirmEmailChangeRequest")

export const changeEmailRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/email",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: ChangeEmailRequest } } } },
  responses: {
    204: { description: "A code was emailed to the new address; the email does not change yet" },
    400: errorContent("The new email or the current password is invalid, or the new email is the current one"),
    401: errorContent("There is no valid session"),
    403: errorContent("The current password is incorrect"),
    409: errorContent("A verified user already holds the new email"),
    429: errorContent("Too many wrong current passwords for this user, or too many codes sent to the new email"),
  },
})

export const confirmEmailChangeRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/email/verify",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: ConfirmEmailChangeRequest } } } },
  responses: {
    200: {
      description: "The email was changed",
      content: { "application/json": { schema: CurrentUserResponse } },
    },
    400: errorContent("The code is malformed, incorrect, expired or burnt, or there is no pending change"),
    401: errorContent("There is no valid session"),
    409: errorContent("A verified user took the new email meanwhile"),
  },
})

export const resendEmailChangeRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/email/resend",
  security: sessionSecurity,
  responses: {
    204: { description: "A new code was emailed to the new address" },
    400: errorContent("There is no pending email change"),
    401: errorContent("There is no valid session"),
    429: errorContent("Too many codes sent to the new email"),
  },
})
