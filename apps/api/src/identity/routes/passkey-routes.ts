import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AccountTag } from "../../shared/openapi-tags"
import { PASSKEY_NAME_MAX_LENGTH } from "../domain/passkey"
import { sessionSecurity } from "./auth-routes"

// WebAuthn JSON as the browser library produces and consumes it (D24): the shapes are the standard ones, kept loose where
// the standard grows. The sizes bound what crosses the trust boundary.
const Base64Url = z.string().min(1).max(32768)
const CredentialDescriptor = z.object({
  id: z.string(),
  type: z.literal("public-key").optional(),
  transports: z.array(z.string()).optional(),
})

export const PasskeyRegistrationOptions = z
  .object({
    challenge: z.string(),
    rp: z.object({ name: z.string(), id: z.string().optional() }),
    user: z.object({ id: z.string(), name: z.string(), displayName: z.string() }),
    pubKeyCredParams: z.array(z.object({ type: z.literal("public-key"), alg: z.number() })),
    timeout: z.number().optional(),
    excludeCredentials: z.array(CredentialDescriptor).optional(),
    authenticatorSelection: z
      .object({
        authenticatorAttachment: z.string().optional(),
        residentKey: z.string().optional(),
        requireResidentKey: z.boolean().optional(),
        userVerification: z.string().optional(),
      })
      .optional(),
    attestation: z.string().optional(),
  })
  .openapi("PasskeyRegistrationOptions")

export const PasskeyRegistrationResponse = z
  .object({
    id: Base64Url,
    rawId: Base64Url,
    type: z.literal("public-key"),
    authenticatorAttachment: z.string().max(64).optional(),
    clientExtensionResults: z.record(z.string(), z.unknown()),
    response: z.object({
      clientDataJSON: Base64Url,
      attestationObject: Base64Url,
      authenticatorData: Base64Url.optional(),
      transports: z.array(z.string().max(32)).max(16).optional(),
      publicKeyAlgorithm: z.number().optional(),
      publicKey: Base64Url.optional(),
    }),
  })
  .openapi("PasskeyRegistrationResponse")

export const PasskeyItem = z
  .object({
    id: z.uuid(),
    name: z.string(),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime().nullable(),
  })
  .openapi("PasskeyItem")

// `limit` is the cap of D22, so clients need no hard-coded number.
export const PasskeyListResponse = z
  .object({ passkeys: z.array(PasskeyItem), limit: z.number().int() })
  .openapi("PasskeyListResponse")

// Only a string of 1 to 128 characters: the sign-up rules must not leak here (D32).
export const PasskeyRegistrationOptionsRequest = z
  .object({ currentPassword: z.string().min(1).max(128) })
  .openapi("PasskeyRegistrationOptionsRequest")

export const AddPasskeyRequest = z
  .object({
    name: z.string().trim().min(1).max(PASSKEY_NAME_MAX_LENGTH),
    response: PasskeyRegistrationResponse,
  })
  .openapi("AddPasskeyRequest")

export const RemovePasskeyRequest = z
  .object({ currentPassword: z.string().min(1).max(128) })
  .openapi("RemovePasskeyRequest")

export const listPasskeysRoute = createRoute({
  method: "get",
  tags: [AccountTag],
  path: "/v1/users/me/passkeys",
  security: sessionSecurity,
  responses: {
    200: {
      description: "The caller's passkeys, oldest first, and the most a User may have. Two-factor authentication is on while the list is not empty",
      content: { "application/json": { schema: PasskeyListResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})

export const passkeyRegistrationOptionsRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/passkeys/registration-options",
  security: sessionSecurity,
  request: {
    body: { required: true, content: { "application/json": { schema: PasskeyRegistrationOptionsRequest } } },
  },
  responses: {
    200: {
      description: "Options for navigator.credentials.create(); their challenge is kept for 5 minutes, for one save",
      content: { "application/json": { schema: PasskeyRegistrationOptions } },
    },
    400: errorContent("The current password is missing or invalid"),
    401: errorContent("There is no valid session"),
    403: errorContent("The current password is incorrect"),
    409: errorContent("The caller already has the most passkeys a User may have"),
    429: errorContent("Too many wrong current passwords for this user"),
  },
})

export const addPasskeyRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/passkeys",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: AddPasskeyRequest } } } },
  responses: {
    201: {
      description: "The passkey was verified and saved, and the passkey-added notice emailed. The other sessions stay open",
      content: { "application/json": { schema: PasskeyItem } },
    },
    400: errorContent(
      "The body is invalid, the response does not verify (passkey_rejected), or there is no live registration challenge (code_expired)",
    ),
    401: errorContent("There is no valid session"),
    409: errorContent("The caller already has the most passkeys a User may have"),
  },
})

export const removePasskeyRoute = createRoute({
  method: "delete",
  tags: [AccountTag],
  path: "/v1/users/me/passkeys/{id}",
  security: sessionSecurity,
  request: {
    params: z.object({ id: z.uuid() }),
    body: { required: true, content: { "application/json": { schema: RemovePasskeyRequest } } },
  },
  responses: {
    204: {
      description:
        "The passkey is removed and the passkey-removed notice emailed when it is the caller's; an unknown, removed or foreign id changes nothing. Removing the last passkey turns two-factor authentication off",
    },
    400: errorContent("The id or the current password is invalid"),
    401: errorContent("There is no valid session"),
    403: errorContent("The current password is incorrect"),
    429: errorContent("Too many wrong current passwords for this user"),
  },
})
