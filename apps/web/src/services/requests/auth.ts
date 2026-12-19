import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { DecodingError, unwrap, unwrapNoContent, unwrapOrNoContent } from "./errors"

interface Credentials {
  readonly email: string
  readonly password: string
}

type SessionResponse = components["schemas"]["SessionResponse"]
type VerificationRequiredResponse = components["schemas"]["VerificationRequiredResponse"]
type SecondFactorRequiredResponse = components["schemas"]["SecondFactorRequiredResponse"]
type PasskeyAuthenticationResponse = components["schemas"]["PasskeyAuthenticationResponse"]

export type AuthOutcome =
  | { readonly status: "signedIn"; readonly email: string }
  | { readonly status: "verificationRequired"; readonly email: string; readonly verificationToken: string }

export type LogInOutcome = AuthOutcome | { readonly status: "secondFactorRequired"; readonly secondFactorToken: string }

// The two answers are told apart by key (D30). The session token is also in the body; the browser relies on the HttpOnly cookie and drops it.
const toOutcome = (data: SessionResponse | VerificationRequiredResponse): AuthOutcome =>
  "verificationToken" in data
    ? { status: "verificationRequired", email: data.email, verificationToken: data.verificationToken }
    : { status: "signedIn", email: data.email }

export const signUp = async (credentials: Credentials) =>
  toOutcome(await unwrap(apiClient.POST("/v1/auth/sign-up", { body: credentials })))

// A third answer for a User with passkeys: only the step token, no email (D14).
export const logIn = async (credentials: Credentials): Promise<LogInOutcome> => {
  const data = await unwrap(apiClient.POST("/v1/auth/log-in", { body: credentials }))
  return "secondFactorToken" in data ? { status: "secondFactorRequired", secondFactorToken: data.secondFactorToken } : toOutcome(data)
}

export const verify = async (input: { readonly verificationToken: string; readonly code: string }) => {
  const { email } = await unwrap(apiClient.POST("/v1/auth/verify", { body: input }))
  return { email }
}

export const resendVerification = (input: { readonly verificationToken: string }) =>
  unwrapNoContent(apiClient.POST("/v1/auth/verification/resend", { body: input }))

export const requestPasswordReset = async (input: { readonly email: string }) => {
  const { resetToken } = await unwrap(apiClient.POST("/v1/auth/password-reset", { body: input }))
  return { resetToken }
}

// A User with passkeys gets 204: the password is changed, every session ended, none created (D27).
export const resetPassword = async (input: { readonly resetToken: string; readonly code: string; readonly newPassword: string }) => {
  const data = await unwrapOrNoContent(apiClient.POST("/v1/auth/password-reset/confirm", { body: input }))
  return data === undefined ? ({ status: "passwordChanged" } as const) : ({ status: "signedIn", email: data.email } as const)
}

export const requestPasskeyOptions = (secondFactorToken: string) =>
  unwrap(apiClient.POST("/v1/auth/second-factor/passkey/options", { body: { secondFactorToken } }))

interface PasskeyInput {
  readonly secondFactorToken: string
  readonly response: PasskeyAuthenticationResponse
}

export const signInWithPasskey = async (input: PasskeyInput) => {
  const data = await unwrap(apiClient.POST("/v1/auth/second-factor/passkey", { body: input }))
  if (!("email" in data)) throw new DecodingError(new Error("Expected a session"))
  return { email: data.email }
}

// The mobile page asks for a one-time code instead of a session; the app exchanges it with its own token (D26).
export const handOffPasskey = async (input: PasskeyInput) => {
  const data = await unwrap(apiClient.POST("/v1/auth/second-factor/passkey", { body: { ...input, handoff: true } }))
  if (!("handoffCode" in data)) throw new DecodingError(new Error("Expected a handoff code"))
  return { handoffCode: data.handoffCode }
}

export const sendSecondFactorCode = (secondFactorToken: string) =>
  unwrapNoContent(apiClient.POST("/v1/auth/second-factor/email-code", { body: { secondFactorToken } }))

export const verifySecondFactorCode = async (input: { readonly secondFactorToken: string; readonly code: string }) => {
  const { email } = await unwrap(apiClient.POST("/v1/auth/second-factor/email-code/verify", { body: input }))
  return { email }
}

export const logOut = () => unwrapNoContent(apiClient.POST("/v1/auth/log-out"))
