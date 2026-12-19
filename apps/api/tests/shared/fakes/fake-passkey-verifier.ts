import type {
  PasskeyAuthenticationResponse,
  PasskeyRegistrationResponse,
  PasskeyVerifier,
} from "../../../src/shared/passkey-verifier"

// A deterministic authenticator: the "browser" signs a challenge by echoing it in clientDataJSON, so a response only
// verifies against the challenge it was made for. `attestationObject: "invalid"` is a response the library rejects.
export const fakeRegistration = (
  challenge: string,
  overrides: { credentialId?: string; valid?: boolean } = {},
): PasskeyRegistrationResponse => {
  const credentialId = overrides.credentialId ?? "credential-1"
  return {
    id: credentialId,
    rawId: credentialId,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      clientDataJSON: challenge,
      attestationObject: overrides.valid === false ? "invalid" : "valid",
      transports: ["internal", "hybrid"],
    },
  }
}

export const fakeAssertion = (
  challenge: string,
  credentialId: string,
  overrides: { valid?: boolean } = {},
): PasskeyAuthenticationResponse => ({
  id: credentialId,
  rawId: credentialId,
  type: "public-key",
  clientExtensionResults: {},
  response: {
    clientDataJSON: challenge,
    authenticatorData: "authenticator-data",
    signature: overrides.valid === false ? "invalid" : "valid",
  },
})

export interface FakePasskeyVerifier extends PasskeyVerifier {
  // What the service asked the ceremony for, so a test can check the RP and origin it was given.
  readonly calls: {
    readonly registrationOptions: { rpId: string; rpName: string; userId: string; userName: string; existing: readonly { id: string; transports?: readonly string[] }[] }[]
    readonly verifyRegistration: { challenge: string; origin: string; rpId: string }[]
    readonly authenticationOptions: { rpId: string; allow: readonly { id: string }[] }[]
    readonly verifyAuthentication: { challenge: string; origin: string; rpId: string; credentialId: string }[]
  }
  // The challenge handed out by the last options call.
  readonly lastChallenge: () => string
}

export const createFakePasskeyVerifier = (): FakePasskeyVerifier => {
  let counter = 0
  let last = ""
  const calls: FakePasskeyVerifier["calls"] = {
    registrationOptions: [],
    verifyRegistration: [],
    authenticationOptions: [],
    verifyAuthentication: [],
  }
  const nextChallenge = () => {
    counter += 1
    last = `challenge-${counter}`
    return last
  }
  return {
    calls,
    lastChallenge: () => last,
    registrationOptions: async (input) => {
      calls.registrationOptions.push(input)
      return {
        challenge: nextChallenge(),
        rp: { name: input.rpName, id: input.rpId },
        user: { id: input.userId, name: input.userName, displayName: input.userName },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        excludeCredentials: input.existing.map(({ id }) => ({ id, type: "public-key" as const })),
        attestation: "none",
      }
    },
    verifyRegistration: async ({ response, challenge, origin, rpId }) => {
      calls.verifyRegistration.push({ challenge, origin, rpId })
      if (response.response.clientDataJSON !== challenge || response.response.attestationObject === "invalid") return undefined
      return {
        credentialId: response.id,
        publicKey: `public-key-of-${response.id}`,
        counter: 0,
        transports: response.response.transports ?? [],
      }
    },
    authenticationOptions: async (input) => {
      calls.authenticationOptions.push(input)
      return {
        challenge: nextChallenge(),
        rpId: input.rpId,
        userVerification: "preferred",
        allowCredentials: input.allow.map(({ id }) => ({ id, type: "public-key" as const })),
      }
    },
    verifyAuthentication: async ({ response, challenge, origin, rpId, credential }) => {
      calls.verifyAuthentication.push({ challenge, origin, rpId, credentialId: credential.credentialId })
      if (response.response.clientDataJSON !== challenge || response.response.signature === "invalid") return undefined
      return { counter: credential.counter + 1 }
    },
  }
}
