import { afterEach, beforeEach, describe, expect, test } from "vitest"
import { PasskeyPromptError } from "../../src/services/passkey-authentication"
import { defaultPasskeyName, registerPasskey } from "../../src/services/passkey-registration"
import { fakeAttestationOnTheWire, installFakeCredentials, removeFakeCredentials } from "../support/fake-credentials"

const options = {
  challenge: "Y2hhbGxlbmdl",
  rp: { name: "Harness", id: "example.com" },
  user: { id: "dXNlcg", name: "ada@example.com", displayName: "ada@example.com" },
  pubKeyCredParams: [{ type: "public-key" as const, alg: -7 }],
  excludeCredentials: [{ id: "AQID", type: "public-key" as const, transports: ["internal", "bogus"] }],
}

describe("registerPasskey", () => {
  let credentials: ReturnType<typeof installFakeCredentials>
  beforeEach(() => {
    credentials = installFakeCredentials()
  })
  afterEach(removeFakeCredentials)

  test("shows the browser prompt and resolves to the response in the contract's shape", async () => {
    await expect(registerPasskey(options)).resolves.toEqual(fakeAttestationOnTheWire)

    expect(credentials.create).toHaveBeenCalledOnce()
  })

  test("hands the server's options to the browser, dropping transports it does not know", async () => {
    await registerPasskey(options)

    const { publicKey } = credentials.create.mock.calls[0]?.[0] as { publicKey: { rp: unknown; excludeCredentials: { transports: string[] }[] } }
    expect(publicKey.rp).toEqual({ name: "Harness", id: "example.com" })
    expect(publicKey.excludeCredentials[0]?.transports).toEqual(["internal"])
  })

  test("throws a PasskeyPromptError when the prompt is cancelled", async () => {
    credentials.cancelCreate()

    await expect(registerPasskey(options)).rejects.toBeInstanceOf(PasskeyPromptError)
  })
})

describe("defaultPasskeyName", () => {
  test.each([
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Chrome on macOS"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0", "Firefox on Windows"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", "Safari on iOS"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 EdgA/120.0", "Edge on Android"],
  ])("names %s as %s", (userAgent, name) => {
    expect(defaultPasskeyName(userAgent)).toBe(name)
  })

  test("falls back to My passkey for an unknown browser", () => {
    expect(defaultPasskeyName("curl/8.0")).toBe("My passkey")
  })
})
