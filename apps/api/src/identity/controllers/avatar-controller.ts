import type { RouteHandler } from "@hono/zod-openapi"

import type { AvatarStorage } from "../../shared/avatar-storage"
import type { confirmAvatarRoute, removeAvatarRoute, requestAvatarUploadRoute } from "../routes/avatar-routes"
import type { AvatarService } from "../services/avatar-service"
import type { SessionEnv } from "./session-middleware"
import { toCurrentUserResponse } from "./user-controller"

export const createAvatarController = ({
  avatarService,
  avatarStorage,
}: {
  readonly avatarService: AvatarService
  readonly avatarStorage: AvatarStorage | undefined
}) => {
  const requestUpload: RouteHandler<typeof requestAvatarUploadRoute, SessionEnv> = async (context) => {
    const result = await avatarService.requestUpload({
      userId: context.get("session").userId,
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "too_many_attempts":
          return context.json({ code: result.code }, 429)
        case "storage_unavailable":
          return context.json({ code: result.code }, 503)
        default:
          return result satisfies never
      }
    }
    return context.json(
      { uploadUrl: result.uploadUrl, key: result.key, expiresAt: result.expiresAt.toISOString() },
      200,
    )
  }

  const confirm: RouteHandler<typeof confirmAvatarRoute, SessionEnv> = async (context) => {
    const result = await avatarService.confirm({
      userId: context.get("session").userId,
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "avatar_not_uploaded":
          return context.json({ code: result.code }, 400)
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        case "storage_unavailable":
          return context.json({ code: result.code }, 503)
        default:
          return result satisfies never
      }
    }
    return context.json(toCurrentUserResponse(result.profile, avatarStorage), 200)
  }

  const remove: RouteHandler<typeof removeAvatarRoute, SessionEnv> = async (context) => {
    const result = await avatarService.remove({ userId: context.get("session").userId })
    if (!result.ok) {
      switch (result.code) {
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        case "storage_unavailable":
          return context.json({ code: result.code }, 503)
        default:
          return result satisfies never
      }
    }
    return context.body(null, 204)
  }

  return { requestUpload, confirm, remove }
}
