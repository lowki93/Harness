import { vi } from "vitest"

const bytes = (...values: number[]) => new Uint8Array(values).buffer

// What the browser hands back after a passkey assertion; the base64url values the test expects on the wire.
export const fakeAssertion = {
  id: "credential-1",
  rawId: bytes(1, 2, 3),
  type: "public-key",
  authenticatorAttachment: "platform",
  response: {
    authenticatorData: bytes(4, 5),
    clientDataJSON: bytes(6, 7),
    signature: bytes(8, 9),
    userHandle: null,
  },
  getClientExtensionResults: () => ({}),
}

export const fakeAssertionOnTheWire = {
  id: "credential-1",
  rawId: "AQID",
  type: "public-key",
  authenticatorAttachment: "platform",
  clientExtensionResults: {},
  response: { authenticatorData: "BAU", clientDataJSON: "Bgc", signature: "CAk" },
}

// What the browser hands back after a passkey registration, and the base64url values the test expects on the wire.
export const fakeAttestation = {
  id: "credential-2",
  rawId: bytes(1, 2, 3),
  type: "public-key",
  authenticatorAttachment: "platform",
  response: {
    attestationObject: bytes(10, 11),
    clientDataJSON: bytes(6, 7),
    getTransports: () => ["internal"],
  },
  getClientExtensionResults: () => ({}),
}

export const fakeAttestationOnTheWire = {
  id: "credential-2",
  rawId: "AQID",
  type: "public-key",
  authenticatorAttachment: "platform",
  clientExtensionResults: {},
  response: { attestationObject: "Cgs", clientDataJSON: "Bgc", transports: ["internal"] },
}

// Stands in for the browser's passkey prompts (`navigator.credentials.get` and `.create`) and WebAuthn support check.
export const installFakeCredentials = () => {
  const get = vi.fn(async (_options?: unknown) => fakeAssertion as unknown)
  const create = vi.fn(async (_options?: unknown) => fakeAttestation as unknown)
  vi.stubGlobal("PublicKeyCredential", class {})
  Object.defineProperty(navigator, "credentials", { value: { get, create }, configurable: true })
  const closed = () => new DOMException("The operation either timed out or was not allowed.", "NotAllowedError")
  return {
    get,
    create,
    // The User closes the prompt or no passkey matches.
    cancel: () => get.mockRejectedValue(closed()),
    // The User closes the registration prompt.
    cancelCreate: () => create.mockRejectedValue(closed()),
  }
}

export const removeFakeCredentials = () => {
  Reflect.deleteProperty(navigator, "credentials")
}
