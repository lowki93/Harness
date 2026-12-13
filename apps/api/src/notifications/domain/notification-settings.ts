import { NotificationTypes, type NotificationType } from "./notification"

export const NotificationChannels = ["email", "push"] as const

export type NotificationChannel = (typeof NotificationChannels)[number]

// One switched-off cell of the matrix. Storage keeps only these: no row means on (D20).
export interface OptOut {
  readonly type: NotificationType
  readonly channel: NotificationChannel
}

export interface ChannelSwitches {
  readonly email: boolean
  readonly push: boolean
}

export interface NotificationSettings {
  readonly newSignIn: ChannelSwitches
  readonly deviceLoggedOut: ChannelSwitches
}

const settingsKey = {
  new_sign_in: "newSignIn",
  device_logged_out: "deviceLoggedOut",
} as const satisfies Record<NotificationType, keyof NotificationSettings>

export const isEnabled = (optOuts: readonly OptOut[], type: NotificationType, channel: NotificationChannel) =>
  !optOuts.some((optOut) => optOut.type === type && optOut.channel === channel)

const switchesFor = (optOuts: readonly OptOut[], type: NotificationType): ChannelSwitches => ({
  email: isEnabled(optOuts, type, "email"),
  push: isEnabled(optOuts, type, "push"),
})

// Every switch is on unless an opt-out row says otherwise (AC15).
export const settingsFromOptOuts = (optOuts: readonly OptOut[]): NotificationSettings => ({
  newSignIn: switchesFor(optOuts, "new_sign_in"),
  deviceLoggedOut: switchesFor(optOuts, "device_logged_out"),
})

export const optOutsFromSettings = (settings: NotificationSettings): readonly OptOut[] =>
  NotificationTypes.flatMap((type) =>
    NotificationChannels.filter((channel) => !settings[settingsKey[type]][channel]).map((channel) => ({ type, channel })),
  )
