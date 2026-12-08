import type { RouteHandler } from "@hono/zod-openapi"

import type { AvatarStorage } from "../../shared/avatar-storage"
import type { ProfileEvents } from "../../shared/profile-events"
import type { UserProfile } from "../domain/user"
import type { meRoute, profileEventsRoute, updateProfileRoute } from "../routes/user-routes"
import type { ProfileService } from "../services/profile-service"
import { toProfileView } from "../services/profile-view"
import type { SessionService } from "../services/session-service"
import type { UserService } from "../services/user-service"
import type { SessionEnv } from "./session-middleware"

export const createUserController = ({
  userService,
  sessionService,
  profileService,
  avatarStorage,
  profileEvents,
}: {
  readonly userService: UserService
  readonly sessionService: SessionService
  readonly profileService: ProfileService
  readonly avatarStorage: AvatarStorage | undefined
  readonly profileEvents: ProfileEvents
}) => {
  const toResponse = (profile: UserProfile) => toProfileView(profile, avatarStorage)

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

  // The session middleware already answered 401 JSON without a session; the stream starts only after the profile is read.
  // context.body keeps the renewal cookie the middleware set.
  const events: RouteHandler<typeof profileEventsRoute, SessionEnv> = async (context) => {
    const session = context.get("session")
    const profile = await userService.currentUser(session)
    if (profile === undefined) return context.json({ code: "unauthenticated" } as const, 401)
    const stream = await profileEvents.open({
      userId: session.userId,
      sessionId: session.sessionId,
      profile: toResponse(profile),
    })
    // The session may have ended while the stream was being registered, and its close missed the stream: look again
    // now that it is registered, so one of the close and this check always sees the other.
    if (!(await sessionService.isActive(session))) {
      await stream.cancel()
      return context.json({ code: "unauthenticated" } as const, 401)
    }
    return context.body(stream, 200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    })
  }

  return { me, updateProfile, events }
}
