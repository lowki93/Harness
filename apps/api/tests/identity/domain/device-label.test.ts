import { describe, expect, test } from "bun:test"

import { deviceLabel } from "../../../src/identity/domain/device-label"

const macChrome =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

describe("deviceLabel", () => {
  test.each([
    [macChrome, "Chrome on macOS"],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
      "Edge on Windows",
    ],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0", "Firefox on Linux"],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
      "Safari on macOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 OPR/111.0.0.0",
      "Opera on Windows",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
      "Chrome on Android",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      "Safari on iOS",
    ],
    [
      "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1",
      "Chrome on iPadOS",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15",
      "Firefox on iOS",
    ],
    [
      "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Chrome on ChromeOS",
    ],
    ["Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0", "Firefox on Android"],
  ])("labels a browser as a browser on an OS (%#)", (userAgent, label) => {
    expect(deviceLabel(userAgent)).toBe(label)
  })

  test("labels the Harness iOS app by device type", () => {
    expect(deviceLabel("Harness-iOS/1.0 (iPhone)")).toBe("Harness app on iPhone")
    expect(deviceLabel("Harness-iOS/1.0 (iPad)")).toBe("Harness app on iPad")
  })

  test("labels the Harness Android app", () => {
    expect(deviceLabel("Harness-Android/1.0")).toBe("Harness app on Android")
  })

  test("keeps the browser alone when the OS is unknown", () => {
    expect(deviceLabel("Mozilla/5.0 (PlayStation 5) Firefox/127.0")).toBe("Firefox")
  })

  test("keeps the OS alone when the browser is unknown", () => {
    expect(deviceLabel("SomeClient/1.0 (Windows NT 10.0)")).toBe("Windows")
  })

  test("answers null for no header, an empty header and garbage", () => {
    expect(deviceLabel(undefined)).toBeNull()
    expect(deviceLabel("")).toBeNull()
    expect(deviceLabel("curl/8.4.0")).toBeNull()
    expect(deviceLabel("???")).toBeNull()
  })
})
