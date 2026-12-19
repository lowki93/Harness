// Port for the WebAuthn ceremonies (D24, D30). The identity context depends on this; the SimpleWebAuthn adapter
// implements it. Every value crossing it is JSON-safe: binary fields are base64url strings.

export interface PasskeyCredential {
  // Base64url credential id.
  readonly credentialId: string
  // Base64url COSE public key.
  readonly publicKey: string
  readonly counter: number
  readonly transports: readonly string[]
}

export interface PasskeyDescriptor {
  readonly id: string
  readonly type?: "public-key"
  readonly transports?: string[]
}

// Arrays are mutable in the options: they are what the routes answer as JSON.
export interface PasskeyRegistrationOptions {
  readonly challenge: string
  readonly rp: { readonly name: string; readonly id?: string }
  readonly user: { readonly id: string; readonly name: string; readonly displayName: string }
  readonly pubKeyCredParams: { readonly type: "public-key"; readonly alg: number }[]
  readonly timeout?: number
  readonly excludeCredentials?: PasskeyDescriptor[]
  readonly authenticatorSelection?: {
    readonly authenticatorAttachment?: string | undefined
    readonly residentKey?: string
    readonly requireResidentKey?: boolean
    readonly userVerification?: string
  }
  readonly attestation?: string
}

export interface PasskeyAuthenticationOptions {
  readonly challenge: string
  readonly rpId?: string
  readonly timeout?: number
  readonly allowCredentials?: PasskeyDescriptor[]
  readonly userVerification?: string
}

// What the browser returns from navigator.credentials.create() / .get(), already JSON-encoded.
export interface PasskeyRegistrationResponse {
  readonly id: string
  readonly rawId: string
  readonly type: "public-key"
  readonly authenticatorAttachment?: string | undefined
  readonly clientExtensionResults: Readonly<Record<string, unknown>>
  readonly response: {
    readonly clientDataJSON: string
    readonly attestationObject: string
    readonly authenticatorData?: string | undefined
    readonly transports?: readonly string[] | undefined
    readonly publicKeyAlgorithm?: number | undefined
    readonly publicKey?: string | undefined
  }
}

export interface PasskeyAuthenticationResponse {
  readonly id: string
  readonly rawId: string
  readonly type: "public-key"
  readonly authenticatorAttachment?: string | undefined
  readonly clientExtensionResults: Readonly<Record<string, unknown>>
  readonly response: {
    readonly clientDataJSON: string
    readonly authenticatorData: string
    readonly signature: string
    readonly userHandle?: string | undefined
  }
}

export interface PasskeyVerifier {
  readonly registrationOptions: (input: {
    readonly rpId: string
    readonly rpName: string
    readonly userId: string
    readonly userName: string
    readonly existing: readonly PasskeyDescriptor[]
  }) => Promise<PasskeyRegistrationOptions>
  // The credential to store, or undefined when the response does not verify against the challenge, origin and RP ID.
  readonly verifyRegistration: (input: {
    readonly response: PasskeyRegistrationResponse
    readonly challenge: string
    readonly origin: string
    readonly rpId: string
  }) => Promise<PasskeyCredential | undefined>
  readonly authenticationOptions: (input: {
    readonly rpId: string
    readonly allow: readonly PasskeyDescriptor[]
  }) => Promise<PasskeyAuthenticationOptions>
  // The new sign counter, or undefined when the assertion does not verify. The counter is reported, never enforced (D30).
  readonly verifyAuthentication: (input: {
    readonly response: PasskeyAuthenticationResponse
    readonly challenge: string
    readonly origin: string
    readonly rpId: string
    readonly credential: PasskeyCredential
  }) => Promise<{ readonly counter: number } | undefined>
}
