import { describe, expect, test } from "bun:test"

import { stravaAuthorizeUrl } from "../../../src/strava/domain/authorize-url"

const base = { clientId: "12345", appBaseUrl: "https://harness.example.com:8443" }

describe("stravaAuthorizeUrl", () => {
  test("web returns to the Activities page on the base URL", () => {
    const url = new URL(stravaAuthorizeUrl(base))

    expect(url.origin + url.pathname).toBe("https://www.strava.com/oauth/authorize")
    expect(url.searchParams.get("redirect_uri")).toBe("https://harness.example.com:8443/activities")
  })

  test("mobile uses Strava's mobile endpoint and returns to harness://<hostname>/strava, without the port", () => {
    const url = new URL(stravaAuthorizeUrl({ ...base, client: "mobile" }))

    expect(url.origin + url.pathname).toBe("https://www.strava.com/oauth/mobile/authorize")
    expect(url.searchParams.get("redirect_uri")).toBe("harness://harness.example.com/strava")
    expect(url.searchParams.get("scope")).toBe("activity:read_all,activity:write")
    expect(url.searchParams.has("state")).toBe(false)
  })
})
