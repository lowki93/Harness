import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { ErrorResponse } from "../../../src/shared/errors"
import { CurrentUserResponse } from "../../../src/identity/routes/user-routes"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../services/support"

const setup = () => {
  const recording = createRecordingMailer()
  const app = createApp({
    checkDatabase: async () => {},
    ...createInMemoryRepositories(),
    mailer: recording.mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  const signUpAs = (email: string) => signUpVerified(app, recording, email)
  return { app, recording, signUpAs }
}

const put = (app: ReturnType<typeof setup>["app"], token: string, body: unknown) =>
  app.request("/v1/users/me/profile", {
    method: "PUT",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })

const me = (app: ReturnType<typeof setup>["app"], token: string) =>
  app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("PUT /v1/users/me/profile", () => {
  test("returns 200 with the saved profile, the username lower-cased", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")

    const response = await put(app, token, { username: "Kevin_B", fullName: " Kevin Bacon " })

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json())).toEqual({
      email: "ada@example.com",
      username: "kevin_b",
      fullName: "Kevin Bacon",
      avatarUrl: null,
    })
  })

  test("a changed profile shows on the next GET /v1/users/me", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")
    await put(app, token, { username: "kevin_b", fullName: "Kevin" })

    const response = await me(app, token)

    expect(CurrentUserResponse.parse(await response.json())).toEqual({
      email: "ada@example.com",
      username: "kevin_b",
      fullName: "Kevin",
      avatarUrl: null,
    })
  })

  test("returns 400 invalid_input for a broken username and saves neither field", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")

    const response = await put(app, token, { username: "ab", fullName: "Kevin" })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    expect(CurrentUserResponse.parse(await (await me(app, token)).json())).toMatchObject({ username: null, fullName: null })
  })

  test("returns 400 invalid_input for a full name over 50 characters", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")

    const response = await put(app, token, { username: "kevin_b", fullName: "x".repeat(51) })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    expect(CurrentUserResponse.parse(await (await me(app, token)).json())).toMatchObject({ username: null })
  })

  test("returns 400 invalid_input when a key is missing or the strings are oversized", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")

    for (const body of [{ username: "kevin_b" }, { fullName: null }, { username: "x".repeat(201), fullName: null }]) {
      const response = await put(app, token, body)
      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    }
  })

  test("returns 409 username_taken for a name held by another user in any case", async () => {
    const { app, signUpAs } = setup()
    const ada = await signUpAs("ada@example.com")
    const grace = await signUpAs("grace@example.com")
    await put(app, ada.token, { username: "kevin_b", fullName: null })

    const response = await put(app, grace.token, { username: "KEVIN_B", fullName: null })

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "username_taken" })
  })

  test("returns 409 username_taken for a reserved name", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")

    const response = await put(app, token, { username: "Admin", fullName: null })

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "username_taken" })
  })

  test("clears both fields with null", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")
    await put(app, token, { username: "kevin_b", fullName: "Kevin" })

    const response = await put(app, token, { username: null, fullName: null })

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json())).toMatchObject({ username: null, fullName: null })
  })

  test("asks for no password and sends no mail", async () => {
    const { app, recording, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")
    const before = recording.sent.length

    const response = await put(app, token, { username: "kevin_b", fullName: "Kevin" })

    expect(response.status).toBe(200)
    expect(recording.sent).toHaveLength(before)
  })

  test("returns 401 unauthenticated without credentials", async () => {
    const { app } = setup()

    const response = await app.request("/v1/users/me/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: null, fullName: null }),
    })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
  })
})

describe("GET /v1/users/me for a new user", () => {
  test("returns null username, full name and avatar after sign-up", async () => {
    const { app, signUpAs } = setup()
    const { token } = await signUpAs("ada@example.com")

    const response = await me(app, token)

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json())).toEqual({
      email: "ada@example.com",
      username: null,
      fullName: null,
      avatarUrl: null,
    })
  })
})
