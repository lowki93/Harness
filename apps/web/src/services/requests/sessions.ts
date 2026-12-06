import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

export const fetchSessions = async () => {
  const { sessions } = await unwrap(apiClient.GET("/v1/users/me/sessions"))
  return sessions
}

export const logOutSession = (id: string) =>
  unwrapNoContent(apiClient.POST("/v1/users/me/sessions/{id}/log-out", { params: { path: { id } } }))

export const logOutOtherSessions = () => unwrapNoContent(apiClient.POST("/v1/users/me/sessions/log-out-others"))
