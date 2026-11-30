import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

interface Credentials {
  readonly email: string
  readonly password: string
}

// The API also returns the session token in the body; the browser relies on the HttpOnly cookie and drops it.
export const signUp = async (credentials: Credentials) => {
  const { email } = await unwrap(apiClient.POST("/v1/auth/sign-up", { body: credentials }))
  return { email }
}

export const logIn = async (credentials: Credentials) => {
  const { email } = await unwrap(apiClient.POST("/v1/auth/log-in", { body: credentials }))
  return { email }
}

export const logOut = () => unwrapNoContent(apiClient.POST("/v1/auth/log-out"))
