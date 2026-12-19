import {
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server"
import { isoBase64URL } from "@simplewebauthn/server/helpers"

import type {
  PasskeyAuthenticationOptions,
  PasskeyAuthenticationResponse,
  PasskeyRegistrationOptions,
  PasskeyRegistrationResponse,
  PasskeyVerifier,
} from "./passkey-verifier"

// The routes validated the shape; the library takes the same JSON with mutable arrays and its own transport union.
// The library's option types differ only in readonly/optional strictness, so its output is cast to the port's.
const toRegistration = (response: PasskeyRegistrationResponse) => response as unknown as RegistrationResponseJSON
const toAuthentication = (response: PasskeyAuthenticationResponse) => response as unknown as AuthenticationResponseJSON

// The only place that knows SimpleWebAuthn (D24). Attestation "none", user verification and resident key
// "preferred" (D30). A response that does not verify, or cannot be parsed, is undefined, never a throw.
export const createSimpleWebAuthnVerifier = (): PasskeyVerifier => ({
  registrationOptions: async ({ rpId, rpName, userId, userName, existing }) => {
    const options = await generateRegistrationOptions({
      rpName,
      rpID: rpId,
      userName,
      userID: new TextEncoder().encode(userId),
      attestationType: "none",
      authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
      excludeCredentials: existing.map(({ id, transports }) => ({
        id,
        ...(transports === undefined ? {} : { transports: [...transports] }),
      })),
    })
    return options as unknown as PasskeyRegistrationOptions
  },

  verifyRegistration: async ({ response, challenge, origin, rpId }) => {
    try {
      const result = await verifyRegistrationResponse({
        response: toRegistration(response),
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpId,
        requireUserVerification: false,
      })
      if (!result.verified) return undefined
      const { credential } = result.registrationInfo
      return {
        credentialId: credential.id,
        publicKey: isoBase64URL.fromBuffer(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ?? [],
      }
    } catch {
      return undefined
    }
  },

  authenticationOptions: async ({ rpId, allow }) =>
    (await generateAuthenticationOptions({
      rpID: rpId,
      userVerification: "preferred",
      allowCredentials: allow.map(({ id, transports }) => ({
        id,
        ...(transports === undefined ? {} : { transports: [...transports] }),
      })),
    })) as unknown as PasskeyAuthenticationOptions,

  verifyAuthentication: async ({ response, challenge, origin, rpId, credential }) => {
    try {
      const result = await verifyAuthenticationResponse({
        response: toAuthentication(response),
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpId,
        requireUserVerification: false,
        credential: {
          id: credential.credentialId,
          publicKey: isoBase64URL.toBuffer(credential.publicKey),
          counter: credential.counter,
          transports: [...credential.transports] as never,
        },
      })
      return result.verified ? { counter: result.authenticationInfo.newCounter } : undefined
    } catch {
      return undefined
    }
  },
})
