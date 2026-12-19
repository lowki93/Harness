import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AuthTag } from "../../shared/openapi-tags"
import { normaliseEmail } from "../domain/email"

export const SessionResponse = z
  .object({ token: z.string(), email: z.string() })
  .openapi("SessionResponse")

export const VerificationRequiredResponse = z
  .object({ verificationToken: z.string(), email: z.string() })
  .openapi("VerificationRequiredResponse")

// Told apart from `VerificationRequiredResponse` by its key (D28).
export const SecondFactorRequiredResponse = z
  .object({ secondFactorToken: z.string().min(1).max(128) })
  .openapi("SecondFactorRequiredResponse")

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

// Trust boundary (D24): exactly six digits, and a token of a bounded size.
export const VerifyRequest = z
  .object({
    verificationToken: z.string().min(1).max(128),
    code: z.string().regex(/^\d{6}$/),
  })
  .openapi("VerifyRequest")

export const ResendVerificationRequest = z
  .object({ verificationToken: z.string().min(1).max(128) })
  .openapi("ResendVerificationRequest")

export const PasswordResetRequest = z
  .object({ email: z.string().overwrite(normaliseEmail).max(254).email() })
  .openapi("PasswordResetRequest")

export const PasswordResetResponse = z.object({ resetToken: z.string() }).openapi("PasswordResetResponse")

// Trust boundary: exactly six digits, a token of a bounded size, and the sign-up password rule.
export const PasswordResetConfirmRequest = z
  .object({
    resetToken: z.string().min(1).max(128),
    code: z.string().regex(/^\d{6}$/),
    newPassword: z.string().min(8).max(128),
  })
  .openapi("PasswordResetConfirmRequest")

// Only the first 512 characters are read: the controller turns them into a short device label and drops the rest.
export const DeviceHeaders = z.object({
  "user-agent": z.string().overwrite((value) => value.slice(0, 512)).optional(),
})

export const sessionSecurity = [{ bearerAuth: [] }, { cookieAuth: [] }]

export const signUpRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/sign-up",
  request: { body: { required: true, content: { "application/json": { schema: SignUpRequest } } } },
  responses: {
    201: {
      description: "The user was created unverified and a code was emailed; no session is opened",
      content: { "application/json": { schema: VerificationRequiredResponse } },
    },
    400: errorContent("The email or the password is invalid"),
    409: errorContent("A verified user already exists with this email"),
    429: errorContent("Too many sign-ups from this connection, or too many codes sent to this email"),
  },
})

export const logInRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/log-in",
  request: {
    headers: DeviceHeaders,
    body: { required: true, content: { "application/json": { schema: LogInRequest } } },
  },
  responses: {
    200: {
      description: "The caller is signed in",
      content: { "application/json": { schema: SessionResponse } },
    },
    202: {
      description:
        "The password is right but a step remains, told apart by the key: `verificationToken` when the email is not verified (a new code was emailed), `secondFactorToken` when the User has passkeys; no session is opened",
      content: { "application/json": { schema: z.union([VerificationRequiredResponse, SecondFactorRequiredResponse]) } },
    },
    400: errorContent("The request body is invalid"),
    401: errorContent("The email or the password is wrong"),
    429: errorContent("Too many failed attempts for this email, or too many codes sent to it"),
  },
})

export const logOutRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/log-out",
  security: sessionSecurity,
  responses: {
    204: { description: "The session was deleted and the cookie cleared" },
    401: errorContent("There is no valid session"),
  },
})

export const verifyRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/verify",
  request: {
    headers: DeviceHeaders,
    body: { required: true, content: { "application/json": { schema: VerifyRequest } } },
  },
  responses: {
    200: {
      description: "The email is verified and the caller is signed in",
      content: { "application/json": { schema: SessionResponse } },
    },
    400: errorContent("The request body is invalid, the code is wrong, or the code expired or ran out of attempts"),
    401: errorContent("The verification token is unknown or stale"),
  },
})

export const resendVerificationRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/verification/resend",
  request: { body: { required: true, content: { "application/json": { schema: ResendVerificationRequest } } } },
  responses: {
    204: { description: "A new code was emailed; the token stays valid" },
    400: errorContent("The request body is invalid"),
    401: errorContent("The verification token is unknown or stale"),
    429: errorContent("Too many codes sent to this email"),
  },
})

export const passwordResetRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/password-reset",
  request: { body: { required: true, content: { "application/json": { schema: PasswordResetRequest } } } },
  responses: {
    202: {
      description: "A reset token; a code was emailed if an account exists for the address",
      content: { "application/json": { schema: PasswordResetResponse } },
    },
    400: errorContent("The email is invalid"),
    429: errorContent("Too many codes sent to this email, or too many reset requests from this connection"),
  },
})

export const confirmPasswordResetRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/password-reset/confirm",
  request: {
    headers: DeviceHeaders,
    body: { required: true, content: { "application/json": { schema: PasswordResetConfirmRequest } } },
  },
  responses: {
    200: {
      description: "The password was replaced, the other sessions were revoked and the caller is signed in",
      content: { "application/json": { schema: SessionResponse } },
    },
    204: {
      description:
        "The password was replaced and every session ended, but the User has passkeys: no session is opened, they log in and pass the second factor",
    },
    400: errorContent(
      "The request body is invalid, the code or the token is wrong, or the code expired or ran out of attempts",
    ),
    429: errorContent(
      "Too many confirms from this connection, or too many wrong reset codes for this user in the last hour",
    ),
  },
})
