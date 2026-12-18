import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { ErrorResponse } from "../../../src/shared/errors"
import { CurrentUserResponse, ProfileEvent } from "../../../src/identity/routes/user-routes"
import { createInProcessProfileEvents } from "../../../src/shared/in-process-profile-events"
import type { ProfileEvents } from "../../../src/shared/profile-events"
import { ProfileHub } from "../../../src/shared/profile-hub"
import { createFakeTimers } from "../../shared/fakes/fake-timers"
import { createInMemoryAvatarStorage } from "../../shared/fakes/in-memory-avatar-storage"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../services/support"

type Repositories = ReturnType<typeof createInMemoryRepositories>

const setup = (wrapEvents: (events: ProfileEvents, repositories: Repositories) => ProfileEvents = (events) => events) => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const avatars = createInMemoryAvatarStorage({ now: () => current })
  const hub = new ProfileHub({ timers: createFakeTimers().timers })
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    avatarStorage: avatars.storage,
    profileEvents: wrapEvents(createInProcessProfileEvents(hub), repositories),
  })
  return {
    app,
    avatars,
    recording,
    userIdOf: async (email: string) => (await repositories.userRepository.findByEmail(email))?.id ?? "",
    signUpAs: (email: string) => signUpVerified(app, recording, email),
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

type Context = ReturnType<typeof setup>

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })
const openEvents = (context: Context, headers: Record<string, string>) => context.app.request("/v1/users/me/events", { headers })

// Reads the events of a response body one chunk at a time.
const streamOf = (response: Response) => {
  const reader = response.body?.getReader()
  if (reader === undefined) throw new Error("no body")
  const decoder = new TextDecoder()
  return {
    next: async () => decoder.decode((await reader.read()).value),
    // The data of the next `profile` event, parsed with the contract schema.
    nextProfile: async () => {
      const text = decoder.decode((await reader.read()).value)
      const data = /^event: profile\ndata: (.*)\n\n$/.exec(text)?.[1]
      if (data === undefined) throw new Error(`not a profile event: ${text}`)
      return ProfileEvent.parse(JSON.parse(data))
    },
    // The `notifications` event every stream sends right after `profile`.
    nextNotifications: async () => decoder.decode((await reader.read()).value),
    cancel: () => reader.cancel(),
  }
}

let info: Mock<typeof console.info>
beforeEach(() => {
  info = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  info.mockRestore()
})

describe("GET /v1/users/me/events", () => {
  test("answers 401 JSON before any stream without a session", async () => {
    const context = setup()

    const response = await openEvents(context, {})

    expect(response.status).toBe(401)
    expect(response.headers.get("content-type")).toContain("application/json")
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
  })

  test("answers 401 for an unknown token", async () => {
    const context = setup()

    const response = await openEvents(context, bearer("nope"))

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
  })

  test("opens an event stream with the current profile first, for a Bearer token", async () => {
    const context = setup()
    const { token } = await context.signUpAs("ada@example.com")

    const response = await openEvents(context, bearer(token))

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/event-stream")
    expect(response.headers.get("cache-control")).toBe("no-cache")
    expect(response.headers.get("x-accel-buffering")).toBe("no")
    const stream = streamOf(response)
    expect(await stream.next()).toBe(
      `event: profile\ndata: ${JSON.stringify({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })}\n\n`,
    )
    await stream.cancel()
  })

  test("sends a notifications event with an empty object right after the profile", async () => {
    const context = setup()
    const { token } = await context.signUpAs("ada@example.com")

    const stream = streamOf(await openEvents(context, bearer(token)))
    await stream.nextProfile()

    expect(await stream.nextNotifications()).toBe("event: notifications\ndata: {}\n\n")
    await stream.cancel()
  })

  test("opens the same stream for the session cookie", async () => {
    const context = setup()
    const { token } = await context.signUpAs("ada@example.com")

    const response = await openEvents(context, { cookie: `harness_session=${token}` })

    expect(response.status).toBe(200)
    const stream = streamOf(response)
    expect((await stream.nextProfile()).email).toBe("ada@example.com")
    await stream.cancel()
  })

  test("keeps the renewal cookie the session middleware sets", async () => {
    const context = setup()
    const { token } = await context.signUpAs("ada@example.com")
    context.advance(2 * 24 * 60 * 60 * 1000)

    const response = await openEvents(context, { cookie: `harness_session=${token}` })

    expect(response.status).toBe(200)
    expect(response.headers.get("set-cookie") ?? "").toContain(`harness_session=${token}`)
    await response.body?.cancel()
  })

  test("answers 401 and cancels the stream when the session ends while the stream is being registered", async () => {
    let opened: ReadableStream<Uint8Array> | undefined
    const context = setup((events, repositories) => ({
      ...events,
      open: async (input) => {
        // The session ends after the middleware check and before the stream is registered: its close misses the stream.
        await repositories.sessionRepository.delete(input.sessionId)
        opened = await events.open(input)
        return opened
      },
    }))
    const { token } = await context.signUpAs("ada@example.com")

    const response = await openEvents(context, bearer(token))

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
    // A cancelled stream is over: reading it ends at once instead of waiting for an event.
    expect(await opened?.getReader().read()).toEqual({ done: true, value: undefined })
  })

  test("the first event has the exact body of GET /v1/users/me", async () => {
    const context = setup()
    const { token } = await context.signUpAs("ada@example.com")
    await context.app.request("/v1/users/me/profile", {
      method: "PUT",
      headers: { ...bearer(token), "content-type": "application/json" },
      body: JSON.stringify({ username: "ada", fullName: "Ada Lovelace" }),
    })
    const me = CurrentUserResponse.parse(await (await context.app.request("/v1/users/me", { headers: bearer(token) })).json())

    const stream = streamOf(await openEvents(context, bearer(token)))

    expect(await stream.nextProfile()).toEqual(me)
    await stream.cancel()
  })
})

describe("live profile updates end to end", () => {
  const putProfile = (context: Context, token: string, body: unknown) =>
    context.app.request("/v1/users/me/profile", {
      method: "PUT",
      headers: { ...bearer(token), "content-type": "application/json" },
      body: JSON.stringify(body),
    })

  // Two sessions of the same user: A listens, B writes.
  const twoSessions = async () => {
    const context = setup()
    const first = await context.signUpAs("ada@example.com")
    const login = await context.app.request("/v1/auth/log-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ada@example.com", password: "correct horse" }),
    })
    const second = (await login.json()) as { token: string }
    const listener = streamOf(await openEvents(context, bearer(first.token)))
    await listener.nextProfile()
    await listener.nextNotifications()
    return { context, listener, writerToken: second.token, listenerToken: first.token }
  }

  test("a profile PUT from another session of the user reaches the open stream", async () => {
    const { context, listener, writerToken } = await twoSessions()

    await putProfile(context, writerToken, { username: "kevin_b", fullName: "Kevin Bacon" })

    expect(await listener.nextProfile()).toEqual({
      email: "ada@example.com",
      username: "kevin_b",
      fullName: "Kevin Bacon",
      avatarUrl: null,
    })
    await listener.cancel()
  })

  test("the author's own stream gets the event too", async () => {
    const { context, listener, listenerToken } = await twoSessions()

    await putProfile(context, listenerToken, { username: "kevin_b", fullName: null })

    expect((await listener.nextProfile()).username).toBe("kevin_b")
    await listener.cancel()
  })

  test("avatar confirm then remove publish the url then null", async () => {
    const { context, listener, writerToken } = await twoSessions()
    const userId = await context.userIdOf("ada@example.com")
    const key = `avatars/${userId}/11111111-1111-1111-1111-111111111111.jpg`
    context.avatars.put(key)

    await context.app.request("/v1/users/me/avatar", {
      method: "PUT",
      headers: { ...bearer(writerToken), "content-type": "application/json" },
      body: JSON.stringify({ key }),
    })
    const set = await listener.nextProfile()
    await context.app.request("/v1/users/me/avatar", { method: "DELETE", headers: bearer(writerToken) })
    const removed = await listener.nextProfile()

    expect(set.avatarUrl).toBe(`https://media.test/${key}`)
    expect(removed.avatarUrl).toBeNull()
    await listener.cancel()
  })

  test("another user's stream receives nothing", async () => {
    const context = setup()
    const ada = await context.signUpAs("ada@example.com")
    const grace = await context.signUpAs("grace@example.com")
    const graceStream = streamOf(await openEvents(context, bearer(grace.token)))
    await graceStream.nextProfile()
    await graceStream.nextNotifications()
    const adaStream = streamOf(await openEvents(context, bearer(ada.token)))
    await adaStream.nextProfile()
    await adaStream.nextNotifications()

    await putProfile(context, ada.token, { username: "ada", fullName: null })
    await adaStream.nextProfile()
    // Grace's own write is the next thing her stream shows, so Ada's change never reached it.
    await putProfile(context, grace.token, { username: "grace", fullName: null })

    expect(await graceStream.nextProfile()).toMatchObject({ email: "grace@example.com", username: "grace" })
    await graceStream.cancel()
    await adaStream.cancel()
  })

  test("a failed write publishes nothing", async () => {
    const { context, listener, writerToken } = await twoSessions()

    const rejected = await putProfile(context, writerToken, { username: "ab", fullName: null })
    await putProfile(context, writerToken, { username: "valid_name", fullName: null })

    expect(rejected.status).toBe(400)
    expect((await listener.nextProfile()).username).toBe("valid_name")
    await listener.cancel()
  })

  test("logging out ends the stream of that session", async () => {
    const { context, listener, listenerToken } = await twoSessions()

    await context.app.request("/v1/auth/log-out", { method: "POST", headers: bearer(listenerToken) })

    expect((await listener.next()) satisfies string).toBe("")
  })
})
