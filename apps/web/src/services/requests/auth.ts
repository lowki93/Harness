import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

interface Credentials {
  readonly email: string
  readonly password: string
}

type SessionResponse = components["schemas"]["SessionResponse"]
type VerificationRequiredResponse = components["schemas"]["VerificationRequiredResponse"]

export type AuthOutcome =
  | { readonly status: "signedIn"; readonly email: string }
  | { readonly status: "verificationRequired"; readonly email: string; readonly verificationToken: string }

// The two answers are told apart by key (D30). The session token is also in the body; the browser relies on the HttpOnly cookie and drops it.
const toOutcome = (data: SessionResponse | VerificationRequiredResponse): AuthOutcome =>
  "verificationToken" in data
    ? { status: "verificationRequired", email: data.email, verificationToken: data.verificationToken }
    : { status: "signedIn", email: data.email }

export const signUp = async (credentials: Credentials) =>
  toOutcome(await unwrap(apiClient.POST("/v1/auth/sign-up", { body: credentials })))

export const logIn = async (credentials: Credentials) =>
  toOutcome(await unwrap(apiClient.POST("/v1/auth/log-in", { body: credentials })))

export const verify = async (input: { readonly verificationToken: string; readonly code: string }) => {
  const { email } = await unwrap(apiClient.POST("/v1/auth/verify", { body: input }))
  return { email }
}

export const resendVerification = (input: { readonly verificationToken: string }) =>
  unwrapNoContent(apiClient.POST("/v1/auth/verification/resend", { body: input }))

export const logOut = () => unwrapNoContent(apiClient.POST("/v1/auth/log-out"))
