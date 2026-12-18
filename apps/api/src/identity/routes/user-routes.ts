import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AccountTag } from "../../shared/openapi-tags"
import { sessionSecurity } from "./auth-routes"

export const CurrentUserResponse = z
  .object({
    email: z.string(),
    username: z.string().nullable(),
    fullName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .openapi("CurrentUserResponse")

// The data of every `profile` event of GET /v1/users/me/events: exactly the GET /v1/users/me body.
export const ProfileEvent = z
  .object({
    email: z.string(),
    username: z.string().nullable(),
    fullName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .openapi("ProfileEvent")

// The data of every `notifications` event of GET /v1/users/me/events: always an empty object, a signal to refetch.
export const NotificationsEvent = z.object({}).openapi("NotificationsEvent")

// Raw strings, only bounded here: the username and full name rules live in the profile service.
export const UpdateProfileRequest = z
  .object({
    username: z.string().max(200).nullable(),
    fullName: z.string().max(200).nullable(),
  })
  .openapi("UpdateProfileRequest")

export const meRoute = createRoute({
  method: "get",
  tags: [AccountTag],
  path: "/v1/users/me",
  security: sessionSecurity,
  responses: {
    200: {
      description: "The signed-in user",
      content: { "application/json": { schema: CurrentUserResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})

export const updateProfileRoute = createRoute({
  method: "put",
  tags: [AccountTag],
  path: "/v1/users/me/profile",
  security: sessionSecurity,
  request: { body: { required: true, content: { "application/json": { schema: UpdateProfileRequest } } } },
  responses: {
    200: {
      description: "The profile was saved",
      content: { "application/json": { schema: CurrentUserResponse } },
    },
    400: errorContent("A field breaks its rule; nothing was saved"),
    401: errorContent("There is no valid session"),
    409: errorContent("The username is taken or reserved"),
  },
})

export const profileEventsRoute = createRoute({
  method: "get",
  tags: [AccountTag],
  path: "/v1/users/me/events",
  security: sessionSecurity,
  responses: {
    200: {
      description:
        "A Server-Sent Events stream. The first events are `profile` then `notifications`. Each `profile` event carries the whole profile: first the current one, then one per change. Each `notifications` event has the data `{}` and means the user's notifications changed: refetch them. A `: ping` comment arrives every 25 seconds. The server ends the stream after 30 minutes or when the session ends.",
      content: { "text/event-stream": { schema: { oneOf: [{ $ref: "#/components/schemas/ProfileEvent" }, { $ref: "#/components/schemas/NotificationsEvent" }] } } },
    },
    401: errorContent("There is no valid session"),
  },
})
