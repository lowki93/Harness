import { apiClient } from "../api"
import { unwrap } from "./errors"

export const fetchCurrentUser = async () => {
  const { email } = await unwrap(apiClient.GET("/v1/users/me"))
  return { email }
}
