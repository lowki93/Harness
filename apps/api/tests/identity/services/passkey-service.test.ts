import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { MAX_PASSKEYS, REGISTRATION_LIFETIME_MS } from "../../../src/identity/domain/passkey"
import { fakeRegistration } from "../../shared/fakes/fake-passkey-verifier"
import { credentials, setup } from "./support"

const MINUTE = 60 * 1000

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const signedIn = async (context: ReturnType<typeof setup>) => {
  const { token } = await context.signUpAndVerify()
  const result = await context.sessionService.authenticate(token)
  if (!result.ok) throw new Error("session not found")
  return result.session
}

// Asks for the options with the right password and answers the challenge the verifier handed out.
const optionsFor = async (context: ReturnType<typeof setup>, session: Awaited<ReturnType<typeof signedIn>>) => {
  const result = await context.passkeyService.registrationOptions({ session, currentPassword: credentials.password })
  if (!result.ok) throw new Error(`options refused: ${result.code}`)
  return result.options
}

const addPasskey = async (
  context: ReturnType<typeof setup>,
  session: Awaited<ReturnType<typeof signedIn>>,
  credentialId: string,
  name = "Chrome on macOS",
) => {
  const options = await optionsFor(context, session)
  const result = await context.passkeyService.register({
    session,
    name,
    response: fakeRegistration(options.challenge, { credentialId }),
  })
  if (!result.ok) throw new Error(`register refused: ${result.code}`)
  return result.passkey
}

describe("passkeyService.registrationOptions", () => {
  test("answers creation options for the right password, for the RP of the web origin", async () => {
    const context = setup()
    const session = await signedIn(context)

    const options = await optionsFor(context, session)

    expect(options.challenge).toBe(context.verifier.lastChallenge())
    expect(context.verifier.calls.registrationOptions).toEqual([
      { rpId: "harness.example.com", rpName: "Harness", userId: session.userId, userName: credentials.email, existing: [] },
    ])
  })

  test("excludes the passkeys the User already has", async () => {
    const context = setup()
    const session = await signedIn(context)
    await addPasskey(context, session, "credential-1")

    await optionsFor(context, session)

    expect(context.verifier.calls.registrationOptions.at(-1)?.existing).toEqual([
      { id: "credential-1", transports: ["internal", "hybrid"] },
    ])
  })

  test("answers incorrect_password for a wrong password and stores no challenge", async () => {
    const context = setup()
    const session = await signedIn(context)

    const result = await context.passkeyService.registrationOptions({ session, currentPassword: "wrong password" })

    expect(result).toEqual({ ok: false, code: "incorrect_password" })
    expect(context.verifier.calls.registrationOptions).toEqual([])
  })

  test("the 6th wrong password in 15 minutes answers too_many_attempts, counted with change password", async () => {
    const context = setup()
    const session = await signedIn(context)
    for (let index = 0; index < 3; index++) {
      await context.accountService.changePassword({ session, currentPassword: "wrong password", newPassword: "a brand new secret" })
    }
    for (let index = 0; index < 2; index++) {
      await context.passkeyService.registrationOptions({ session, currentPassword: "wrong password" })
    }

    const blocked = await context.passkeyService.registrationOptions({ session, currentPassword: credentials.password })
    const blockedRemoval = await context.passkeyService.remove({
      session,
      passkeyId: "00000000-0000-4000-8000-000000000000",
      currentPassword: credentials.password,
    })

    expect(blocked).toEqual({ ok: false, code: "too_many_attempts" })
    expect(blockedRemoval).toEqual({ ok: false, code: "too_many_attempts" })
  })

  test("the window ends after 15 minutes", async () => {
    const context = setup()
    const session = await signedIn(context)
    for (let index = 0; index < 5; index++) {
      await context.passkeyService.registrationOptions({ session, currentPassword: "wrong password" })
    }

    context.advance(16 * MINUTE)

    expect((await context.passkeyService.registrationOptions({ session, currentPassword: credentials.password })).ok).toBe(true)
  })

  test("refuses an 11th passkey with passkey_limit_reached", async () => {
    const context = setup()
    const session = await signedIn(context)
    for (let index = 0; index < MAX_PASSKEYS; index++) await addPasskey(context, session, `credential-${index}`)

    const result = await context.passkeyService.registrationOptions({ session, currentPassword: credentials.password })

    expect(result).toEqual({ ok: false, code: "passkey_limit_reached" })
  })
})

describe("passkeyService.register", () => {
  test("saves the verified passkey with its name and no last use, and lists it", async () => {
    const context = setup()
    const session = await signedIn(context)

    const passkey = await addPasskey(context, session, "credential-1", "Work laptop")

    expect(passkey).toMatchObject({ name: "Work laptop", credentialId: "credential-1", lastUsedAt: null, createdAt: context.now() })
    expect(await context.passkeyService.list(session)).toEqual({ passkeys: [passkey], limit: MAX_PASSKEYS })
  })

  test("verifies against the stored challenge, the web origin and the RP ID", async () => {
    const context = setup()
    const session = await signedIn(context)
    const options = await optionsFor(context, session)

    await context.passkeyService.register({ session, name: "Phone", response: fakeRegistration(options.challenge) })

    expect(context.verifier.calls.verifyRegistration).toEqual([
      { challenge: options.challenge, origin: "https://harness.example.com", rpId: "harness.example.com" },
    ])
  })

  test("sends the passkey-added notice to the User's address with the name", async () => {
    const context = setup()
    const session = await signedIn(context)

    await addPasskey(context, session, "credential-1", "Work laptop")

    expect(context.sentTo(credentials.email).at(-1)).toEqual({
      to: credentials.email,
      template: "passkey-added",
      variables: { passkeyName: "Work laptop", addedAt: "2026-01-01 00:00 UTC" },
    })
  })

  test("leaves the User's other sessions open", async () => {
    const context = setup()
    const session = await signedIn(context)
    const other = await context.sessionService.logIn(credentials)
    if (!other.ok || other.status !== "signed_in") throw new Error("log in failed")

    await addPasskey(context, session, "credential-1")

    expect((await context.sessionService.authenticate(other.token)).ok).toBe(true)
    expect((await context.sessionService.list(session)).length).toBe(2)
  })

  test("answers code_expired when no options were asked for", async () => {
    const context = setup()
    const session = await signedIn(context)

    const result = await context.passkeyService.register({ session, name: "Phone", response: fakeRegistration("whatever") })

    expect(result).toEqual({ ok: false, code: "code_expired" })
  })

  test("answers code_expired once the challenge is 5 minutes old", async () => {
    const context = setup()
    const session = await signedIn(context)
    const options = await optionsFor(context, session)
    context.advance(REGISTRATION_LIFETIME_MS)

    const result = await context.passkeyService.register({ session, name: "Phone", response: fakeRegistration(options.challenge) })

    expect(result).toEqual({ ok: false, code: "code_expired" })
    expect((await context.passkeyService.list(session)).passkeys).toEqual([])
  })

  test("answers passkey_rejected for a response that does not verify, saving nothing", async () => {
    const context = setup()
    const session = await signedIn(context)
    const options = await optionsFor(context, session)

    const result = await context.passkeyService.register({
      session,
      name: "Phone",
      response: fakeRegistration(options.challenge, { valid: false }),
    })

    expect(result).toEqual({ ok: false, code: "passkey_rejected" })
    expect((await context.passkeyService.list(session)).passkeys).toEqual([])
    expect(context.sentTo(credentials.email).some((message) => message.template === "passkey-added")).toBe(false)
  })

  test("a challenge works once: a replay answers code_expired", async () => {
    const context = setup()
    const session = await signedIn(context)
    const options = await optionsFor(context, session)
    const response = fakeRegistration(options.challenge)
    await context.passkeyService.register({ session, name: "Phone", response })

    const replay = await context.passkeyService.register({ session, name: "Phone", response })

    expect(replay).toEqual({ ok: false, code: "code_expired" })
    expect((await context.passkeyService.list(session)).passkeys).toHaveLength(1)
  })

  test("answers passkey_rejected for a credential that is already registered", async () => {
    const context = setup()
    const session = await signedIn(context)
    await addPasskey(context, session, "credential-1")
    const options = await optionsFor(context, session)

    const result = await context.passkeyService.register({
      session,
      name: "Same authenticator",
      response: fakeRegistration(options.challenge, { credentialId: "credential-1" }),
    })

    expect(result).toEqual({ ok: false, code: "passkey_rejected" })
  })

  test("refuses to save an 11th passkey with passkey_limit_reached, even with a live challenge", async () => {
    const context = setup()
    const session = await signedIn(context)
    const options = await optionsFor(context, session)
    for (let index = 0; index < MAX_PASSKEYS; index++) {
      // Fill the list around the challenge: it was issued while there was room.
      const filler = await context.passkeyRepository.create({
        userId: session.userId,
        credentialId: `filler-${index}`,
        publicKey: "key",
        counter: 0,
        transports: [],
        name: `Filler ${index}`,
        now: context.now(),
      })
      if (filler === "credential_taken") throw new Error("unexpected duplicate")
    }

    const result = await context.passkeyService.register({ session, name: "Phone", response: fakeRegistration(options.challenge) })

    expect(result).toEqual({ ok: false, code: "passkey_limit_reached" })
    expect((await context.passkeyService.list(session)).passkeys).toHaveLength(MAX_PASSKEYS)
  })
})

describe("passkeyService.list", () => {
  test("answers an empty list and the limit for a User without passkeys", async () => {
    const context = setup()
    const session = await signedIn(context)

    expect(await context.passkeyService.list(session)).toEqual({ passkeys: [], limit: 10 })
  })

  test("lists only the User's own passkeys", async () => {
    const context = setup()
    const session = await signedIn(context)
    await addPasskey(context, session, "credential-1", "Mine")
    const otherSession = await (async () => {
      const signedUp = await context.signUpAndVerify({ email: "grace@example.com", password: "another secret" })
      const result = await context.sessionService.authenticate(signedUp.token)
      if (!result.ok) throw new Error("session not found")
      return result.session
    })()

    expect((await context.passkeyService.list(otherSession)).passkeys).toEqual([])
  })
})

describe("passkeyService.remove", () => {
  test("removes the passkey with the right password and sends the passkey-removed notice", async () => {
    const context = setup()
    const session = await signedIn(context)
    const passkey = await addPasskey(context, session, "credential-1", "Work laptop")
    context.advance(MINUTE)

    const result = await context.passkeyService.remove({ session, passkeyId: passkey.id, currentPassword: credentials.password })

    expect(result).toEqual({ ok: true })
    expect((await context.passkeyService.list(session)).passkeys).toEqual([])
    expect(context.sentTo(credentials.email).at(-1)).toEqual({
      to: credentials.email,
      template: "passkey-removed",
      variables: { passkeyName: "Work laptop", removedAt: "2026-01-01 00:01 UTC" },
    })
  })

  test("keeps the other passkeys when one is removed", async () => {
    const context = setup()
    const session = await signedIn(context)
    const first = await addPasskey(context, session, "credential-1", "First")
    const second = await addPasskey(context, session, "credential-2", "Second")

    await context.passkeyService.remove({ session, passkeyId: first.id, currentPassword: credentials.password })

    expect((await context.passkeyService.list(session)).passkeys).toEqual([second])
  })

  test("answers incorrect_password and keeps the passkey for a wrong password", async () => {
    const context = setup()
    const session = await signedIn(context)
    const passkey = await addPasskey(context, session, "credential-1")
    const sentBefore = context.sent.length

    const result = await context.passkeyService.remove({ session, passkeyId: passkey.id, currentPassword: "wrong password" })

    expect(result).toEqual({ ok: false, code: "incorrect_password" })
    expect((await context.passkeyService.list(session)).passkeys).toEqual([passkey])
    expect(context.sent).toHaveLength(sentBefore)
  })

  test("an unknown id is a no-op: ok, nothing removed, no notice", async () => {
    const context = setup()
    const session = await signedIn(context)
    const passkey = await addPasskey(context, session, "credential-1")
    const sentBefore = context.sent.length

    const result = await context.passkeyService.remove({
      session,
      passkeyId: "00000000-0000-4000-8000-000000000000",
      currentPassword: credentials.password,
    })

    expect(result).toEqual({ ok: true })
    expect((await context.passkeyService.list(session)).passkeys).toEqual([passkey])
    expect(context.sent).toHaveLength(sentBefore)
  })

  test("cannot remove another User's passkey", async () => {
    const context = setup()
    const owner = await signedIn(context)
    const passkey = await addPasskey(context, owner, "credential-1")
    const signedUp = await context.signUpAndVerify({ email: "grace@example.com", password: "another secret" })
    const attacker = await context.sessionService.authenticate(signedUp.token)
    if (!attacker.ok) throw new Error("session not found")

    await context.passkeyService.remove({ session: attacker.session, passkeyId: passkey.id, currentPassword: "another secret" })

    expect((await context.passkeyService.list(owner)).passkeys).toEqual([passkey])
  })
})

describe("deleting the User", () => {
  test("deletes their passkeys and pending challenge with them", async () => {
    const context = setup()
    const session = await signedIn(context)
    await addPasskey(context, session, "credential-1")
    await optionsFor(context, session)

    await context.accountService.deleteUser({ session, currentPassword: credentials.password })

    expect(await context.passkeyRepository.listByUserId(session.userId)).toEqual([])
    expect(await context.passkeyRegistrationRepository.consume(session.userId, context.now())).toBeUndefined()
  })
})
