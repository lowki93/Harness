import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AuthTag } from "../../shared/openapi-tags"
import { DeviceHeaders, SessionResponse } from "./auth-routes"

export { SecondFactorRequiredResponse } from "./auth-routes"

// The token of a pending second factor (D14): a bounded string, like the other tokens.
const SecondFactorToken = z.string().min(1).max(128)
const Base64Url = z.string().min(1).max(32768)

export const SecondFactorTokenRequest = z
  .object({ secondFactorToken: SecondFactorToken })
  .openapi("SecondFactorTokenRequest")

// WebAuthn JSON as the browser library produces and consumes it (D24).
export const PasskeyAuthenticationOptions = z
  .object({
    challenge: z.string(),
    rpId: z.string().optional(),
    timeout: z.number().optional(),
    allowCredentials: z
      .array(
        z.object({
          id: z.string(),
          type: z.literal("public-key").optional(),
          transports: z.array(z.string()).optional(),
        }),
      )
      .optional(),
    userVerification: z.string().optional(),
  })
  .openapi("PasskeyAuthenticationOptions")

export const PasskeyAuthenticationResponse = z
  .object({
    id: Base64Url,
    rawId: Base64Url,
    type: z.literal("public-key"),
    authenticatorAttachment: z.string().max(64).optional(),
    clientExtensionResults: z.record(z.string(), z.unknown()),
    response: z.object({
      clientDataJSON: Base64Url,
      authenticatorData: Base64Url,
      signature: Base64Url,
      userHandle: Base64Url.optional(),
    }),
  })
  .openapi("PasskeyAuthenticationResponse")

// `handoff` asks for a one-time code instead of a session: the browser sheet of a mobile app cannot hold the app's session (D26).
export const SecondFactorPasskeyRequest = z
  .object({
    secondFactorToken: SecondFactorToken,
    response: PasskeyAuthenticationResponse,
    handoff: z.literal(true).optional(),
  })
  .openapi("SecondFactorPasskeyRequest")

export const HandoffCodeResponse = z.object({ handoffCode: z.string() }).openapi("HandoffCodeResponse")

// Trust boundary: exactly six digits and a token of a bounded size, like the verification code.
export const SecondFactorEmailCodeRequest = z
  .object({ secondFactorToken: SecondFactorToken, code: z.string().regex(/^\d{6}$/) })
  .openapi("SecondFactorEmailCodeRequest")

export const HandoffRequest = z
  .object({ secondFactorToken: SecondFactorToken, handoffCode: z.string().min(1).max(128) })
  .openapi("HandoffRequest")

const json = <Schema extends z.ZodType>(schema: Schema) => ({ required: true, content: { "application/json": { schema } } }) as const

export const secondFactorPasskeyOptionsRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/second-factor/passkey/options",
  request: { body: json(SecondFactorTokenRequest) },
  responses: {
    200: {
      description: "Options for the passkey prompt; the challenge is kept on the step",
      content: { "application/json": { schema: PasskeyAuthenticationOptions } },
    },
    400: errorContent("The request body is invalid, or the step is unknown, expired or over: log in again"),
  },
})

export const secondFactorPasskeyRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/second-factor/passkey",
  request: { headers: DeviceHeaders, body: json(SecondFactorPasskeyRequest) },
  responses: {
    200: {
      description:
        "The passkey is verified and the caller is signed in; with `handoff`, a one-time code to exchange for the session instead",
      content: { "application/json": { schema: z.union([SessionResponse, HandoffCodeResponse]) } },
    },
    400: errorContent("The request body is invalid, the passkey was rejected (the step stays), or the step is gone or expired"),
  },
})

export const secondFactorEmailCodeRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/second-factor/email-code",
  request: { body: json(SecondFactorTokenRequest) },
  responses: {
    204: { description: "A six-digit code was emailed; any earlier one no longer works" },
    400: errorContent("The request body is invalid, or the step is unknown, expired or over"),
    429: errorContent("Too many codes sent to this email"),
  },
})

export const secondFactorEmailCodeVerifyRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/second-factor/email-code/verify",
  request: { headers: DeviceHeaders, body: json(SecondFactorEmailCodeRequest) },
  responses: {
    200: {
      description: "The code is right and the caller is signed in; the passkeys are untouched",
      content: { "application/json": { schema: SessionResponse } },
    },
    400: errorContent(
      "The request body is invalid, the code is wrong, or the step expired or ran out of attempts (the fifth wrong code ends it)",
    ),
  },
})

export const secondFactorHandoffRoute = createRoute({
  method: "post",
  tags: [AuthTag],
  path: "/v1/auth/second-factor/handoff",
  request: { headers: DeviceHeaders, body: json(HandoffRequest) },
  responses: {
    200: {
      description: "The handoff code and the token open the session of the app; no cookie is set",
      content: { "application/json": { schema: SessionResponse } },
    },
    400: errorContent("The request body is invalid, or the code is wrong or used, or the step expired"),
  },
})
