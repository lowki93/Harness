import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

type ChangePasswordRequest = components["schemas"]["ChangePasswordRequest"]
type DeleteUserRequest = components["schemas"]["DeleteUserRequest"]
type ChangeEmailRequest = components["schemas"]["ChangeEmailRequest"]
type ConfirmEmailChangeRequest = components["schemas"]["ConfirmEmailChangeRequest"]

export const fetchCurrentUser = async () => {
  const { email } = await unwrap(apiClient.GET("/v1/users/me"))
  return { email }
}

export const changePassword = (input: ChangePasswordRequest) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/password", { body: input }))

export const deleteUser = (input: DeleteUserRequest) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/delete", { body: input }))

export const requestEmailChange = (input: ChangeEmailRequest) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/email", { body: input }))

export const confirmEmailChange = async (input: ConfirmEmailChangeRequest) => {
  const { email } = await unwrap(apiClient.POST("/v1/users/me/email/verify", { body: input }))
  return { email }
}

export const resendEmailChange = () => unwrapNoContent(apiClient.POST("/v1/users/me/email/resend"))
