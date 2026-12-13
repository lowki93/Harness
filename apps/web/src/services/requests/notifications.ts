import type { components } from "@harness/web-client"
import { apiClient } from "../api"
import { unwrap, unwrapNoContent } from "./errors"

export type NotificationSettings = components["schemas"]["NotificationSettings"]
export type NotificationItem = components["schemas"]["Notification"]

export const notificationsKey = ["notifications"] as const
export const notificationSettingsKey = ["notification-settings"] as const

export const fetchNotifications = () => unwrap(apiClient.GET("/v1/users/me/notifications"))

export const markNotificationsRead = () => unwrapNoContent(apiClient.POST("/v1/users/me/notifications/read"))

export const fetchNotificationSettings = () => unwrap(apiClient.GET("/v1/users/me/notification-settings"))

export const saveNotificationSettings = (settings: NotificationSettings) =>
  unwrap(apiClient.PUT("/v1/users/me/notification-settings", { body: settings }))

// The list and its unread count, shared by the top navigation and the Notifications page. Not kept once both are gone, so another user never sees it.
export const notificationsQuery = {
  queryKey: notificationsKey,
  queryFn: fetchNotifications,
  retry: false,
  gcTime: 0,
}

export const notificationSettingsQuery = {
  queryKey: notificationSettingsKey,
  queryFn: fetchNotificationSettings,
  retry: false,
  gcTime: 0,
}
