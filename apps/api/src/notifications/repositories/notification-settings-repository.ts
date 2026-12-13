import type { OptOut } from "../domain/notification-settings"

// Port over the switched-off cells of the settings matrix. Every read and write is scoped to one user.
export interface NotificationSettingsRepository {
  // The user's opt-outs; empty means every switch is on.
  readonly listOptOuts: (userId: string) => Promise<readonly OptOut[]>
  // Makes the given opt-outs the user's whole set, atomically, and leaves other users alone.
  readonly replaceOptOuts: (userId: string, optOuts: readonly OptOut[]) => Promise<void>
}
