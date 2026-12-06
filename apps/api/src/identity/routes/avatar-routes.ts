import { createRoute, z } from "@hono/zod-openapi"

import { AvatarContentTypes, AvatarMaxBytes } from "../../shared/avatar-storage"
import { errorContent } from "../../shared/errors"
import { AccountTag } from "../../shared/openapi-tags"
import { sessionSecurity } from "./auth-routes"
import { CurrentUserResponse } from "./user-routes"

export const AvatarUploadRequest = z
  .object({
    contentType: z.enum(AvatarContentTypes),
    contentLength: z.number().int().min(1).max(AvatarMaxBytes),
  })
  .openapi("AvatarUploadRequest")

export const AvatarUploadResponse = z
  .object({ uploadUrl: z.string(), key: z.string(), expiresAt: z.string() })
  .openapi("AvatarUploadResponse")

export const ConfirmAvatarRequest = z.object({ key: z.string().max(300) }).openapi("ConfirmAvatarRequest")

export const requestAvatarUploadRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/avatar/upload",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: AvatarUploadRequest } } } },
  responses: {
    200: {
      description: "A presigned upload URL, valid for 5 minutes",
      content: { "application/json": { schema: AvatarUploadResponse } },
    },
    400: errorContent("The type or the size is not allowed"),
    401: errorContent("There is no valid session"),
    429: errorContent("Too many upload URLs requested for this user"),
    503: errorContent("Photo storage is unavailable"),
  },
})

export const confirmAvatarRoute = createRoute({
  method: "put",
  tags: [AccountTag],
  path: "/v1/users/me/avatar",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: ConfirmAvatarRequest } } } },
  responses: {
    200: {
      description: "The photo was set",
      content: { "application/json": { schema: CurrentUserResponse } },
    },
    400: errorContent("The key is invalid, or no allowed photo was uploaded under it"),
    401: errorContent("There is no valid session"),
    503: errorContent("Photo storage is unavailable"),
  },
})

export const removeAvatarRoute = createRoute({
  method: "delete",
  tags: [AccountTag],
  path: "/v1/users/me/avatar",
  security: sessionSecurity,
  responses: {
    204: { description: "The photo was removed (also when there was none)" },
    401: errorContent("There is no valid session"),
    503: errorContent("Photo storage is unavailable"),
  },
})
