import type { components } from "@harness/web-client"
import type { QueryClient } from "@tanstack/react-query"
import { apiClient } from "../api"
import { isProfileLive } from "../profile-events"
import { unwrap, unwrapNoContent } from "./errors"

type ChangePasswordRequest = components["schemas"]["ChangePasswordRequest"]
type DeleteUserRequest = components["schemas"]["DeleteUserRequest"]
type UpdateProfileRequest = components["schemas"]["UpdateProfileRequest"]
type ChangeEmailRequest = components["schemas"]["ChangeEmailRequest"]
type ConfirmEmailChangeRequest = components["schemas"]["ConfirmEmailChangeRequest"]

export const fetchCurrentUser = () => unwrap(apiClient.GET("/v1/users/me"))

export const updateProfile = (input: UpdateProfileRequest) =>
  unwrap(apiClient.PUT("/v1/users/me/profile", { body: input }))

export const changePassword = (input: ChangePasswordRequest) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/password", { body: input }))

export const deleteUser = (input: DeleteUserRequest) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/delete", { body: input }))

export const requestEmailChange = (input: ChangeEmailRequest) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/email", { body: input }))

export const confirmEmailChange = (input: ConfirmEmailChangeRequest) =>
  unwrap(apiClient.POST("/v1/users/me/email/verify", { body: input }))

export const resendEmailChange = () => unwrapNoContent(apiClient.POST("/v1/users/me/email/resend"))

export const profileKey = ["profile"] as const

// The profile shown on Signed-in and Profile: kept for the whole signed-in session (gcTime Infinity; sign-in and sign-out clear it) and written by the live stream. Shown again, it is
// reloaded only when the stream is not live (AC7, AC9).
// It goes through the ["session"] query so the launch check and this read share one request while it is in flight.
export const profileQuery = (queryClient: QueryClient) => ({
  queryKey: profileKey,
  queryFn: () => queryClient.fetchQuery({ queryKey: ["session"], queryFn: fetchCurrentUser, staleTime: 0 }),
  retry: false,
  gcTime: Infinity,
  refetchOnMount: () => (isProfileLive() ? false : ("always" as const)),
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
})
