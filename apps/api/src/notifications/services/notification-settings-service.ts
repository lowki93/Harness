import { optOutsFromSettings, settingsFromOptOuts, type NotificationSettings } from "../domain/notification-settings"
import type { NotificationSettingsRepository } from "../repositories/notification-settings-repository"

export interface NotificationSettingsServiceDependencies {
  readonly settings: NotificationSettingsRepository
}

// The type x channel matrix of a user (D2): all on until a switch is turned off (D20).
export const createNotificationSettingsService = ({ settings }: NotificationSettingsServiceDependencies) => ({
  get: async (userId: string) => settingsFromOptOuts(await settings.listOptOuts(userId)),

  // The client always sends the full matrix, so the saved set is exactly what it sent.
  update: async (userId: string, matrix: NotificationSettings) => {
    await settings.replaceOptOuts(userId, optOutsFromSettings(matrix))
    return matrix
  },
})

export type NotificationSettingsService = ReturnType<typeof createNotificationSettingsService>
