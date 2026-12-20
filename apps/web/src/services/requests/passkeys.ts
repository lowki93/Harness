import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

type AddPasskeyInput = components["schemas"]["AddPasskeyRequest"]

export const passkeysKey = ["passkeys"] as const

export const fetchPasskeys = () => unwrap(apiClient.GET("/v1/users/me/passkeys"))

// Checks the current password, stores the challenge and answers the options for the browser prompt (AC1, AC2).
export const requestRegistrationOptions = (currentPassword: string) =>
  unwrap(apiClient.POST("/v1/users/me/passkeys/registration-options", { body: { currentPassword } }))

export const addPasskey = (input: AddPasskeyInput) => unwrap(apiClient.POST("/v1/users/me/passkeys", { body: input }))

export const removePasskey = ({ id, currentPassword }: { readonly id: string; readonly currentPassword: string }) =>
  unwrapNoContent(apiClient.DELETE("/v1/users/me/passkeys/{id}", { params: { path: { id } }, body: { currentPassword } }))
