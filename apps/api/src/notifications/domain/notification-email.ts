import type { MailMessage } from "../../shared/mailer"

const UNKNOWN_DEVICE = "Unknown device"

// "2026-01-01 00:00 UTC": the emails name the moment in UTC, whatever the reader's zone (same format as the security notices).
const formatUtc = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`

// D24: a link to the web Notifications page, no app deep link.
const notificationsLink = (appBaseUrl: string) => `${appBaseUrl}/notifications`

export const newSignInEmail = ({
  to,
  deviceLabel,
  at,
  appBaseUrl,
}: {
  readonly to: string
  readonly deviceLabel: string | null
  readonly at: Date
  readonly appBaseUrl: string
}): MailMessage => ({
  to,
  template: "new-sign-in",
  variables: { deviceLabel: deviceLabel ?? UNKNOWN_DEVICE, signedInAt: formatUtc(at), link: notificationsLink(appBaseUrl) },
})

export const deviceLoggedOutEmail = ({
  to,
  deviceLabel,
  actorDeviceLabel,
  at,
  appBaseUrl,
}: {
  readonly to: string
  readonly deviceLabel: string | null
  readonly actorDeviceLabel: string | null
  readonly at: Date
  readonly appBaseUrl: string
}): MailMessage => ({
  to,
  template: "device-logged-out",
  variables: {
    deviceLabel: deviceLabel ?? UNKNOWN_DEVICE,
    actorDeviceLabel: actorDeviceLabel ?? UNKNOWN_DEVICE,
    loggedOutAt: formatUtc(at),
    link: notificationsLink(appBaseUrl),
  },
})
