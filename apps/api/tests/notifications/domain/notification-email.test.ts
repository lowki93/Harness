import { describe, expect, test } from "bun:test"

import { deviceLoggedOutEmail, newSignInEmail } from "../../../src/notifications/domain/notification-email"

const at = new Date("2026-03-04T05:06:59Z")
const appBaseUrl = "https://harness.example.com"

describe("newSignInEmail", () => {
  test("names the Device, the UTC minute and links to the web Notifications page", () => {
    expect(newSignInEmail({ to: "ada@example.com", deviceLabel: "Chrome on macOS", at, appBaseUrl })).toEqual({
      to: "ada@example.com",
      template: "new-sign-in",
      variables: {
        deviceLabel: "Chrome on macOS",
        signedInAt: "2026-03-04 05:06 UTC",
        link: "https://harness.example.com/notifications",
      },
    })
  })

  test("falls back to Unknown device without a label", () => {
    const message = newSignInEmail({ to: "ada@example.com", deviceLabel: null, at, appBaseUrl })

    expect(message.variables).toMatchObject({ deviceLabel: "Unknown device" })
  })
})

describe("deviceLoggedOutEmail", () => {
  test("names the logged-out Device, the acting Device, the UTC minute and the link", () => {
    expect(
      deviceLoggedOutEmail({
        to: "ada@example.com",
        deviceLabel: "Firefox on Linux",
        actorDeviceLabel: "Safari on iPhone",
        at,
        appBaseUrl,
      }),
    ).toEqual({
      to: "ada@example.com",
      template: "device-logged-out",
      variables: {
        deviceLabel: "Firefox on Linux",
        actorDeviceLabel: "Safari on iPhone",
        loggedOutAt: "2026-03-04 05:06 UTC",
        link: "https://harness.example.com/notifications",
      },
    })
  })

  test("falls back to Unknown device for either missing label", () => {
    const message = deviceLoggedOutEmail({ to: "ada@example.com", deviceLabel: null, actorDeviceLabel: null, at, appBaseUrl })

    expect(message.variables).toMatchObject({ deviceLabel: "Unknown device", actorDeviceLabel: "Unknown device" })
  })
})
