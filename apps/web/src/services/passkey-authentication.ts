import { type AuthenticationResponseJSON, type PublicKeyCredentialRequestOptionsJSON, startAuthentication } from "@simplewebauthn/browser"
import { apiErrorMessage, passkeyPromptFailedMessage } from "./messages"
import { handOffPasskey, requestPasskeyOptions, signInWithPasskey } from "./requests/auth"

// The browser prompt was cancelled, timed out, or no passkey matched: the step stays and the User can retry (D15).
export class PasskeyPromptError extends Error {
  override readonly name = "PasskeyPromptError"

  constructor(cause: unknown) {
    super("The passkey prompt did not complete", { cause })
  }
}

type Options = Awaited<ReturnType<typeof requestPasskeyOptions>>
type Transport = NonNullable<NonNullable<PublicKeyCredentialRequestOptionsJSON["allowCredentials"]>[number]["transports"]>[number]

const transports: readonly string[] = ["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"]
const isTransport = (value: string): value is Transport => transports.includes(value)
const isVerification = (value: string): value is "required" | "preferred" | "discouraged" =>
  value === "required" || value === "preferred" || value === "discouraged"

// The contract types its optional fields loosely; the browser library wants its own literal types.
const toRequestOptions = (options: Options): PublicKeyCredentialRequestOptionsJSON => ({
  challenge: options.challenge,
  ...(options.rpId === undefined ? {} : { rpId: options.rpId }),
  ...(options.timeout === undefined ? {} : { timeout: options.timeout }),
  ...(options.userVerification !== undefined && isVerification(options.userVerification) ? { userVerification: options.userVerification } : {}),
  ...(options.allowCredentials === undefined
    ? {}
    : {
        allowCredentials: options.allowCredentials.map(({ id, transports: names }) => ({
          id,
          type: "public-key" as const,
          ...(names === undefined ? {} : { transports: names.filter(isTransport) }),
        })),
      }),
})

const toContractResponse = (assertion: AuthenticationResponseJSON) => ({
  ...assertion,
  clientExtensionResults: { ...assertion.clientExtensionResults },
})

const promptForAssertion = async (secondFactorToken: string) => {
  const optionsJSON = toRequestOptions(await requestPasskeyOptions(secondFactorToken))
  const assertion = await startAuthentication({ optionsJSON }).catch((cause: unknown) => {
    throw new PasskeyPromptError(cause)
  })
  return toContractResponse(assertion)
}

// Fetches the options, shows the browser prompt, and signs in with the assertion (cookie session).
export const authenticateWithPasskey = async (secondFactorToken: string) =>
  signInWithPasskey({ secondFactorToken, response: await promptForAssertion(secondFactorToken) })

// Same prompt for the apps: the answer is a one-time code, not a session (D26).
export const authenticateForHandoff = async (secondFactorToken: string) =>
  handOffPasskey({ secondFactorToken, response: await promptForAssertion(secondFactorToken) })

// Hands the browser to the app through its custom scheme; the app swaps the code and its own token for a session (D26).
export const redirectToApp = (url: string) => window.location.assign(url)

export const appHandoffUrl = (handoffCode: string) => `harness://second-factor?code=${encodeURIComponent(handoffCode)}`

// A cancelled prompt and a server refusal both keep the step; each reads its own copy.
export const passkeyFailureMessage = (error: unknown) =>
  error instanceof PasskeyPromptError ? passkeyPromptFailedMessage : apiErrorMessage(error, "secondFactor")
