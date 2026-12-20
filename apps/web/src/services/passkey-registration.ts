import { type PublicKeyCredentialCreationOptionsJSON, type RegistrationResponseJSON, startRegistration } from "@simplewebauthn/browser"
import { PasskeyPromptError } from "./passkey-authentication"
import type { addPasskey, requestRegistrationOptions } from "./requests/passkeys"

type Options = Awaited<ReturnType<typeof requestRegistrationOptions>>
type Registration = Parameters<typeof addPasskey>[0]["response"]
type Transport = NonNullable<NonNullable<PublicKeyCredentialCreationOptionsJSON["excludeCredentials"]>[number]["transports"]>[number]

const transports: readonly string[] = ["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"]
const isTransport = (value: string): value is Transport => transports.includes(value)
const isAttachment = (value: string): value is "platform" | "cross-platform" => value === "platform" || value === "cross-platform"
const isResidentKey = (value: string): value is "discouraged" | "preferred" | "required" =>
  value === "discouraged" || value === "preferred" || value === "required"
const isVerification = (value: string): value is "required" | "preferred" | "discouraged" =>
  value === "required" || value === "preferred" || value === "discouraged"
const isAttestation = (value: string): value is "none" | "direct" | "enterprise" | "indirect" =>
  value === "none" || value === "direct" || value === "enterprise" || value === "indirect"

// The contract types its optional fields loosely; the browser library wants its own literal types.
const toCreationOptions = (options: Options): PublicKeyCredentialCreationOptionsJSON => {
  const selection = options.authenticatorSelection
  return {
    challenge: options.challenge,
    rp: options.rp,
    user: options.user,
    pubKeyCredParams: options.pubKeyCredParams,
    ...(options.timeout === undefined ? {} : { timeout: options.timeout }),
    ...(options.attestation !== undefined && isAttestation(options.attestation) ? { attestation: options.attestation } : {}),
    ...(options.excludeCredentials === undefined
      ? {}
      : {
          excludeCredentials: options.excludeCredentials.map(({ id, transports: names }) => ({
            id,
            type: "public-key" as const,
            ...(names === undefined ? {} : { transports: names.filter(isTransport) }),
          })),
        }),
    ...(selection === undefined
      ? {}
      : {
          authenticatorSelection: {
            ...(selection.authenticatorAttachment !== undefined && isAttachment(selection.authenticatorAttachment)
              ? { authenticatorAttachment: selection.authenticatorAttachment }
              : {}),
            ...(selection.residentKey !== undefined && isResidentKey(selection.residentKey) ? { residentKey: selection.residentKey } : {}),
            ...(selection.requireResidentKey === undefined ? {} : { requireResidentKey: selection.requireResidentKey }),
            ...(selection.userVerification !== undefined && isVerification(selection.userVerification)
              ? { userVerification: selection.userVerification }
              : {}),
          },
        }),
  }
}

// Drops the keys the browser left undefined: the contract's optional fields cannot hold an explicit undefined.
const toContractResponse = (credential: RegistrationResponseJSON): Registration => {
  const { transports: names, publicKeyAlgorithm, publicKey, authenticatorData, ...required } = credential.response
  return {
    id: credential.id,
    rawId: credential.rawId,
    type: credential.type,
    ...(credential.authenticatorAttachment === undefined ? {} : { authenticatorAttachment: credential.authenticatorAttachment }),
    clientExtensionResults: { ...credential.clientExtensionResults },
    response: {
      ...required,
      ...(names === undefined ? {} : { transports: names }),
      ...(publicKeyAlgorithm === undefined ? {} : { publicKeyAlgorithm }),
      ...(publicKey === undefined ? {} : { publicKey }),
      ...(authenticatorData === undefined ? {} : { authenticatorData }),
    },
  }
}

// Shows the browser's passkey prompt for the options the server gave and returns the response to post (AC1).
export const registerPasskey = async (options: Options) => {
  const credential = await startRegistration({ optionsJSON: toCreationOptions(options) }).catch((cause: unknown) => {
    throw new PasskeyPromptError(cause)
  })
  return toContractResponse(credential)
}

const browsers = [
  ["EdgA", "Edge"],
  ["Edg", "Edge"],
  ["OPR", "Opera"],
  ["Firefox", "Firefox"],
  ["FxiOS", "Firefox"],
  ["Chrome", "Chrome"],
  ["CriOS", "Chrome"],
  ["Safari", "Safari"],
] as const

const systems = [
  ["iPhone", "iOS"],
  ["iPad", "iOS"],
  ["Android", "Android"],
  ["Windows", "Windows"],
  ["Mac OS X", "macOS"],
  ["CrOS", "ChromeOS"],
  ["Linux", "Linux"],
] as const

// The name offered in the form, like "Chrome on macOS"; the User can edit it.
export const defaultPasskeyName = (userAgent: string) => {
  const browser = browsers.find(([token]) => userAgent.includes(token))?.[1]
  const system = systems.find(([token]) => userAgent.includes(token))?.[1]
  return browser && system ? `${browser} on ${system}` : "My passkey"
}
