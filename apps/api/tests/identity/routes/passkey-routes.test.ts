import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import {
  PasskeyItem,
  PasskeyListResponse,
  PasskeyRegistrationOptions,
} from "../../../src/identity/routes/passkey-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createFakePasskeyVerifier, fakeRegistration } from "../../shared/fakes/fake-passkey-verifier"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createRecordingMailer, postJson, signUpVerified } from "../services/support"

const MINUTE = 60 * 1000
const email = "ada@example.com"
const password = "correct horse"
const unknownId = "00000000-0000-4000-8000-000000000000"

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const repositories = createInMemoryRepositories()
  const verifier = createFakePasskeyVerifier()
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    passkeyVerifier: verifier,
    mailer: recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return {
    app,
    repositories,
    recording,
    verifier,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

type Context = ReturnType<typeof setup>

const bearer = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" })

const list = (context: Context, token?: string) =>
  context.app.request("/v1/users/me/passkeys", { headers: token === undefined ? {} : bearer(token) })

const askOptions = (context: Context, token: string, body: unknown = { currentPassword: password }) =>
  context.app.request("/v1/users/me/passkeys/registration-options", {
    method: "POST",
    headers: bearer(token),
    body: JSON.stringify(body),
  })

const save = (context: Context, token: string, body: unknown) =>
  context.app.request("/v1/users/me/passkeys", { method: "POST", headers: bearer(token), body: JSON.stringify(body) })

const remove = (context: Context, token: string, id: string, body: unknown = { currentPassword: password }) =>
  context.app.request(`/v1/users/me/passkeys/${id}`, { method: "DELETE", headers: bearer(token), body: JSON.stringify(body) })

const codeOf = async (response: Response) => ErrorResponse.parse(await response.json()).code

// Asks for options then saves a passkey the fake authenticator makes for them.
const addPasskey = async (context: Context, token: string, credentialId: string, name = "Chrome on macOS") => {
  const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())
  const response = await save(context, token, { name, response: fakeRegistration(options.challenge, { credentialId }) })
  expect(response.status).toBe(201)
  return PasskeyItem.parse(await response.json())
}

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("GET /v1/users/me/passkeys", () => {
  test("lists no passkeys and the limit for a User without any", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await list(context, token)

    expect(response.status).toBe(200)
    expect(PasskeyListResponse.parse(await response.json())).toEqual({ passkeys: [], limit: 10 })
  })

  test("lists a saved passkey with its name, date added and no last use", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const added = await addPasskey(context, token, "credential-1", "Work laptop")

    const response = await list(context, token)

    expect(PasskeyListResponse.parse(await response.json()).passkeys).toEqual([added])
    expect(added).toMatchObject({ name: "Work laptop", createdAt: "2026-01-01T00:00:00.000Z", lastUsedAt: null })
  })

  test("answers 401 without a session", async () => {
    const context = setup()

    const response = await list(context)

    expect(response.status).toBe(401)
    expect(await codeOf(response)).toBe("unauthenticated")
  })
})

describe("POST /v1/users/me/passkeys/registration-options", () => {
  test("answers creation options for the right password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await askOptions(context, token)

    expect(response.status).toBe(200)
    const options = PasskeyRegistrationOptions.parse(await response.json())
    expect(options.challenge).toBe(context.verifier.lastChallenge())
    expect(options.rp).toEqual({ name: "Harness", id: "harness.example.com" })
  })

  test("answers 400 incorrect_password for a wrong password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await askOptions(context, token, { currentPassword: "wrong password" })

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("incorrect_password")
  })

  test("answers 429 on the 6th failure in 15 minutes, even for the right password, and recovers after the window", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    for (let index = 0; index < 5; index++) {
      expect((await askOptions(context, token, { currentPassword: "wrong password" })).status).toBe(400)
    }

    const blocked = await askOptions(context, token)

    expect(blocked.status).toBe(429)
    expect(await codeOf(blocked)).toBe("too_many_attempts")
    context.advance(16 * MINUTE)
    expect((await askOptions(context, token)).status).toBe(200)
  })

  test("shares the throttle with change password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    for (let index = 0; index < 5; index++) {
      await context.app.request("/v1/users/me/password", {
        method: "POST",
        headers: bearer(token),
        body: JSON.stringify({ currentPassword: "wrong password", newPassword: "a brand new secret" }),
      })
    }

    const response = await askOptions(context, token)

    expect(response.status).toBe(429)
  })

  test("answers 400 invalid_input without a password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await askOptions(context, token, {})

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("invalid_input")
  })

  test("answers 409 passkey_limit_reached when the User has 10 passkeys", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    for (let index = 0; index < 10; index++) await addPasskey(context, token, `credential-${index}`)

    const response = await askOptions(context, token)

    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe("passkey_limit_reached")
    expect(PasskeyListResponse.parse(await (await list(context, token)).json()).passkeys).toHaveLength(10)
  })

  test("answers 401 without a session", async () => {
    const context = setup()

    const response = await context.app.request("/v1/users/me/passkeys/registration-options", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: password }),
    })

    expect(response.status).toBe(401)
  })
})

describe("POST /v1/users/me/passkeys", () => {
  test("saves the verified passkey and answers 201 with it", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())

    const response = await save(context, token, { name: "Work laptop", response: fakeRegistration(options.challenge) })

    expect(response.status).toBe(201)
    expect(PasskeyItem.parse(await response.json())).toMatchObject({ name: "Work laptop", lastUsedAt: null })
  })

  test("trims the name", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())

    const response = await save(context, token, { name: "  Work laptop  ", response: fakeRegistration(options.challenge) })

    expect(PasskeyItem.parse(await response.json()).name).toBe("Work laptop")
  })

  test.each([[""], ["   "], ["x".repeat(65)]])("answers 400 invalid_input for the name %j", async (name) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())

    const response = await save(context, token, { name, response: fakeRegistration(options.challenge) })

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("invalid_input")
  })

  test("answers 400 invalid_input for a body without a credential response", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await save(context, token, { name: "Phone" })

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("invalid_input")
  })

  test("answers 400 passkey_rejected for a response that does not verify, saving nothing", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())

    const response = await save(context, token, { name: "Phone", response: fakeRegistration(options.challenge, { valid: false }) })

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("passkey_rejected")
    expect(PasskeyListResponse.parse(await (await list(context, token)).json()).passkeys).toEqual([])
  })

  test("answers 400 code_expired when no options were asked for, or after 5 minutes", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const withoutOptions = await save(context, token, { name: "Phone", response: fakeRegistration("challenge") })
    const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())
    context.advance(5 * MINUTE)

    const late = await save(context, token, { name: "Phone", response: fakeRegistration(options.challenge) })

    expect(withoutOptions.status).toBe(400)
    expect(await codeOf(withoutOptions)).toBe("code_expired")
    expect(late.status).toBe(400)
    expect(await codeOf(late)).toBe("code_expired")
  })

  test("answers 409 passkey_limit_reached when the list filled up since the options", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const options = PasskeyRegistrationOptions.parse(await (await askOptions(context, token)).json())
    const { userId } = await (async () => {
      const found = await context.repositories.userRepository.findByEmail(email)
      return { userId: found?.id ?? "" }
    })()
    for (let index = 0; index < 10; index++) {
      await context.repositories.passkeyRepository.create({
        userId,
        credentialId: `filler-${index}`,
        publicKey: "key",
        counter: 0,
        transports: [],
        name: `Filler ${index}`,
        now: new Date("2026-01-01T00:00:00Z"),
      })
    }

    const response = await save(context, token, { name: "Phone", response: fakeRegistration(options.challenge) })

    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe("passkey_limit_reached")
  })

  test("sends the passkey-added notice", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    await addPasskey(context, token, "credential-1", "Work laptop")

    expect(context.recording.sentTo(email).at(-1)).toEqual({
      to: email,
      template: "passkey-added",
      variables: { passkeyName: "Work laptop", addedAt: "2026-01-01 00:00 UTC" },
    })
  })

  test("leaves the other sessions of the User open", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const other = SessionResponse.parse(await (await postJson(context.app, "/v1/auth/log-in", { email, password })).json())

    await addPasskey(context, token, "credential-1")

    const me = await context.app.request("/v1/users/me", { headers: bearer(other.token) })
    expect(me.status).toBe(200)
  })
})

describe("DELETE /v1/users/me/passkeys/{id}", () => {
  test("removes the passkey with the right password, answers 204 and sends the passkey-removed notice", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const added = await addPasskey(context, token, "credential-1", "Work laptop")

    const response = await remove(context, token, added.id)

    expect(response.status).toBe(204)
    expect(PasskeyListResponse.parse(await (await list(context, token)).json()).passkeys).toEqual([])
    expect(context.recording.sentTo(email).at(-1)).toEqual({
      to: email,
      template: "passkey-removed",
      variables: { passkeyName: "Work laptop", removedAt: "2026-01-01 00:00 UTC" },
    })
  })

  test("removing the last passkey leaves the User with none", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const first = await addPasskey(context, token, "credential-1", "First")
    await addPasskey(context, token, "credential-2", "Second")

    await remove(context, token, first.id)

    expect(PasskeyListResponse.parse(await (await list(context, token)).json()).passkeys.map((passkey) => passkey.name)).toEqual([
      "Second",
    ])
  })

  test("answers 400 incorrect_password and keeps the passkey for a wrong password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const added = await addPasskey(context, token, "credential-1")

    const response = await remove(context, token, added.id, { currentPassword: "wrong password" })

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("incorrect_password")
    expect(PasskeyListResponse.parse(await (await list(context, token)).json()).passkeys).toHaveLength(1)
  })

  test("answers 429 once the shared throttle is spent", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const added = await addPasskey(context, token, "credential-1")
    for (let index = 0; index < 5; index++) await remove(context, token, added.id, { currentPassword: "wrong password" })

    const response = await remove(context, token, added.id)

    expect(response.status).toBe(429)
    expect(await codeOf(response)).toBe("too_many_attempts")
  })

  test("answers 204 and changes nothing for an unknown id", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    await addPasskey(context, token, "credential-1")

    const response = await remove(context, token, unknownId)

    expect(response.status).toBe(204)
    expect(PasskeyListResponse.parse(await (await list(context, token)).json()).passkeys).toHaveLength(1)
  })

  test("answers 400 invalid_input for an id that is not a uuid, and for a missing password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const badId = await remove(context, token, "not-a-uuid")
    const noPassword = await remove(context, token, unknownId, {})

    expect(badId.status).toBe(400)
    expect(await codeOf(badId)).toBe("invalid_input")
    expect(noPassword.status).toBe(400)
    expect(await codeOf(noPassword)).toBe("invalid_input")
  })

  test("answers 401 without a session", async () => {
    const context = setup()

    const response = await context.app.request(`/v1/users/me/passkeys/${unknownId}`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: password }),
    })

    expect(response.status).toBe(401)
  })
})
