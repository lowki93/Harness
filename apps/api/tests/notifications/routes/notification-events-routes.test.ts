import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import { createInProcessProfileEvents } from "../../../src/shared/in-process-profile-events"
import type { ProfileEvents, ProfileStreamEvent } from "../../../src/shared/profile-events"
import { ProfileHub } from "../../../src/shared/profile-hub"
import { createFakeTimers } from "../../shared/fakes/fake-timers"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../../identity/services/support"

const password = "correct horse"
const notificationsEvent = "event: notifications\ndata: {}\n\n"

let info: Mock<typeof console.info>
beforeEach(() => {
  info = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  info.mockRestore()
})

const setup = () => {
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const hub = new ProfileHub({ timers: createFakeTimers().timers })
  const inner = createInProcessProfileEvents(hub)
  // Keeps who was signalled so a test can show another user was not.
  const published: { userId: string; event: ProfileStreamEvent }[] = []
  const profileEvents: ProfileEvents = {
    ...inner,
    publish: async (userId, event) => {
      published.push({ userId, event })
      await inner.publish(userId, event)
    },
  }
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: recording.mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    profileEvents,
  })
  return { app, recording, repositories, published }
}

type Context = ReturnType<typeof setup>

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

const logIn = async (context: Context, email: string) => {
  const response = await context.app.request("/v1/auth/log-in", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
  expect(response.status).toBe(200)
  return SessionResponse.parse(await response.json()).token
}

// An open stream whose two opening events (`profile`, `notifications`) are already read.
const openStream = async (context: Context, token: string) => {
  const response = await context.app.request("/v1/users/me/events", { headers: bearer(token) })
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  const next = async () => decoder.decode((await reader.read()).value)
  await next()
  expect(await next()).toBe(notificationsEvent)
  return { next, cancel: () => reader.cancel() }
}

const markRead = (context: Context, token: string) =>
  context.app.request("/v1/users/me/notifications/read", { method: "POST", headers: bearer(token) })

describe("notifications signal end to end", () => {
  test("a log in from Device B signals Device A's open stream", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const streamA = await openStream(context, a.token)

    await logIn(context, "ada@example.com")

    expect(await streamA.next()).toBe(notificationsEvent)
    await streamA.cancel()
  })

  test("marking read signals the user's other streams and the actor's own", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const b = await logIn(context, "ada@example.com")
    const streamA = await openStream(context, a.token)
    const streamB = await openStream(context, b)

    const response = await markRead(context, b)

    expect(response.status).toBe(204)
    expect(await streamA.next()).toBe(notificationsEvent)
    expect(await streamB.next()).toBe(notificationsEvent)
    await streamA.cancel()
    await streamB.cancel()
  })

  test("another user's activity never signals a user's stream", async () => {
    const context = setup()
    await signUpVerified(context.app, context.recording, "ada@example.com")
    const grace = await signUpVerified(context.app, context.recording, "grace@example.com")
    const streamGrace = await openStream(context, grace.token)
    const adaId = (await context.repositories.userRepository.findByEmail("ada@example.com"))?.id ?? ""
    const graceId = (await context.repositories.userRepository.findByEmail("grace@example.com"))?.id ?? ""
    context.published.length = 0

    const adaToken = await logIn(context, "ada@example.com")
    await markRead(context, adaToken)

    expect(context.published.map(({ userId }) => userId)).toEqual([adaId, adaId])
    // Ending Grace's stream shows what it received: nothing, so no signal leaked from Ada.
    await context.app.request("/v1/auth/log-out", { method: "POST", headers: bearer(grace.token) })
    expect(await streamGrace.next()).toBe("")
    expect(context.published.filter(({ userId }) => userId === graceId)).toHaveLength(0)
  })

  test("logging out a session still ends its stream", async () => {
    const context = setup()
    const a = await signUpVerified(context.app, context.recording, "ada@example.com")
    const streamA = await openStream(context, a.token)

    await context.app.request("/v1/auth/log-out", { method: "POST", headers: bearer(a.token) })

    expect(await streamA.next()).toBe("")
  })
})
