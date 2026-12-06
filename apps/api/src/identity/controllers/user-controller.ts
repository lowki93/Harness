import type { RouteHandler } from "@hono/zod-openapi"

import type { UserProfile } from "../domain/user"
import type { meRoute, updateProfileRoute } from "../routes/user-routes"
import type { ProfileService } from "../services/profile-service"
import type { UserService } from "../services/user-service"
import type { SessionEnv } from "./session-middleware"

// The avatar URL is built from the key once the photo routes exist (T4); until then it is always null.
const toResponse = (profile: UserProfile) => ({
  email: profile.email,
  username: profile.username,
  fullName: profile.fullName,
  avatarUrl: null,
})

export const createUserController = ({
  userService,
  profileService,
}: {
  readonly userService: UserService
  readonly profileService: ProfileService
}) => {
  const me: RouteHandler<typeof meRoute, SessionEnv> = async (context) => {
    const profile = await userService.currentUser(context.get("session"))
    if (profile === undefined) return context.json({ code: "unauthenticated" } as const, 401)
    return context.json(toResponse(profile), 200)
  }

  const updateProfile: RouteHandler<typeof updateProfileRoute, SessionEnv> = async (context) => {
    const result = await profileService.update({
      userId: context.get("session").userId,
      ...context.req.valid("json"),
    })
    if (!result.ok) {
      switch (result.code) {
        case "invalid_input":
          return context.json({ code: result.code }, 400)
        case "unauthenticated":
          return context.json({ code: result.code }, 401)
        case "username_taken":
          return context.json({ code: result.code }, 409)
        default:
          return result satisfies never
      }
    }
    return context.json(toResponse(result.profile), 200)
  }

  return { me, updateProfile }
}
