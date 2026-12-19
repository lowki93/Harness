import { describe, expect, test } from "bun:test"

import type { PasskeyAuthenticationResponse, PasskeyRegistrationResponse } from "../../src/shared/passkey-verifier"
import { createSimpleWebAuthnVerifier } from "../../src/shared/simple-webauthn-verifier"
import authenticationFixture from "./fixtures/webauthn-authentication.json"
import registrationFixture from "./fixtures/webauthn-registration.json"

// Fixtures come from a software authenticator (ES256, "none" attestation) bound to harness.example.
const registration = registrationFixture as unknown as {
  rpId: string
  origin: string
  challenge: string
  response: PasskeyRegistrationResponse
}
const authentication = authenticationFixture as unknown as {
  rpId: string
  origin: string
  challenge: string
  credential: { credentialId: string; publicKey: string; counter: number; transports: string[] }
  response: PasskeyAuthenticationResponse
  newCounter: number
}

const verifier = createSimpleWebAuthnVerifier()

describe("SimpleWebAuthn verifier", () => {
  test("verifies a recorded registration and returns the credential to store", async () => {
    const credential = await verifier.verifyRegistration({
      response: registration.response,
      challenge: registration.challenge,
      origin: registration.origin,
      rpId: registration.rpId,
    })
    expect(credential).toEqual({
      credentialId: registration.response.id,
      publicKey: authentication.credential.publicKey,
      counter: 0,
      transports: ["internal", "hybrid"],
    })
  })

  test("rejects a registration answering another challenge", async () => {
    const credential = await verifier.verifyRegistration({
      response: registration.response,
      challenge: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      origin: registration.origin,
      rpId: registration.rpId,
    })
    expect(credential).toBeUndefined()
  })

  test("rejects a registration from another origin", async () => {
    const credential = await verifier.verifyRegistration({
      response: registration.response,
      challenge: registration.challenge,
      origin: "https://evil.example",
      rpId: registration.rpId,
    })
    expect(credential).toBeUndefined()
  })

  test("rejects a malformed registration instead of throwing", async () => {
    const credential = await verifier.verifyRegistration({
      response: { ...registration.response, response: { clientDataJSON: "x", attestationObject: "y" } },
      challenge: registration.challenge,
      origin: registration.origin,
      rpId: registration.rpId,
    })
    expect(credential).toBeUndefined()
  })

  test("verifies a recorded assertion and reports the new counter", async () => {
    const result = await verifier.verifyAuthentication({
      response: authentication.response,
      challenge: authentication.challenge,
      origin: authentication.origin,
      rpId: authentication.rpId,
      credential: authentication.credential,
    })
    expect(result).toEqual({ counter: authentication.newCounter })
  })

  test("rejects an assertion whose signature was tampered with", async () => {
    const signature = authentication.response.response.signature
    const tampered = `${signature.slice(0, -4)}${signature.endsWith("AAAA") ? "BBBB" : "AAAA"}`
    const result = await verifier.verifyAuthentication({
      response: { ...authentication.response, response: { ...authentication.response.response, signature: tampered } },
      challenge: authentication.challenge,
      origin: authentication.origin,
      rpId: authentication.rpId,
      credential: authentication.credential,
    })
    expect(result).toBeUndefined()
  })

  test("builds registration options with the RP, the challenge and the existing credentials excluded", async () => {
    const options = await verifier.registrationOptions({
      rpId: "harness.example",
      rpName: "Harness",
      userId: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
      userName: "ada@example.com",
      existing: [{ id: "abc", transports: ["internal"] }],
    })
    expect(options.rp).toEqual({ name: "Harness", id: "harness.example" })
    expect(options.challenge.length).toBeGreaterThan(20)
    expect(options.excludeCredentials).toEqual([{ id: "abc", type: "public-key", transports: ["internal"] }])
    expect(options.attestation).toBe("none")
    expect(options.authenticatorSelection?.userVerification).toBe("preferred")
    expect(options.authenticatorSelection?.residentKey).toBe("preferred")
  })

  test("builds authentication options limited to the allowed credentials", async () => {
    const options = await verifier.authenticationOptions({
      rpId: "harness.example",
      allow: [{ id: "abc", transports: ["internal"] }],
    })
    expect(options.rpId).toBe("harness.example")
    expect(options.userVerification).toBe("preferred")
    expect(options.allowCredentials).toEqual([{ id: "abc", type: "public-key", transports: ["internal"] }])
  })
})
