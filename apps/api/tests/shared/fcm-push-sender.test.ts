import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createFcmPushSender } from "../../src/shared/fcm-push-sender"
import type { PushData } from "../../src/shared/push-sender"
import { createFakeFcmFetch, type FakeFcmSendAnswer, type FakeFcmTokenAnswer } from "./fakes/fake-fcm-fetch"

const keyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
)
const pem = (der: ArrayBuffer) => {
  const body = Buffer.from(der).toString("base64").replace(/(.{64})/g, "$1\n")
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`
}
const privateKey = pem(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey))

const config = { projectId: "harness-test", clientEmail: "sender@harness-test.iam.gserviceaccount.com", privateKey }
const token = "registration-token-AAA111"
const data: PushData = { notificationId: "n1", type: "new_sign_in", deviceLabel: "Chrome on macOS", actorDeviceLabel: null }
const start = new Date("2026-01-01T10:00:00Z")

const setup = (
  behaviour: { sendAnswer?: (token: string) => FakeFcmSendAnswer; tokenAnswer?: () => FakeFcmTokenAnswer; privateKey?: string } = {},
) => {
  const fake = createFakeFcmFetch({
    ...(behaviour.sendAnswer === undefined ? {} : { sendAnswer: behaviour.sendAnswer }),
    ...(behaviour.tokenAnswer === undefined ? {} : { tokenAnswer: behaviour.tokenAnswer }),
  })
  let current = start
  const sender = createFcmPushSender(
    { ...config, privateKey: behaviour.privateKey ?? config.privateKey },
    { fetch: fake.fetch, now: () => current, timeoutMs: 50 },
  )
  return {
    ...fake,
    sender,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

let info: Mock<typeof console.info>
let error: Mock<typeof console.error>
beforeEach(() => {
  info = spyOn(console, "info").mockImplementation(() => {})
  error = spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  info.mockRestore()
  error.mockRestore()
})

const decode = (segment: string) => JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>

describe("createFcmPushSender access token", () => {
  test("exchanges a service-account JWT signed RS256 for an access token", async () => {
    const { sender, tokenCalls } = setup()

    await sender.send({ token, data })

    expect(tokenCalls()).toHaveLength(1)
    const call = tokenCalls()[0]
    expect(call?.method).toBe("POST")
    expect(call?.headers.get("content-type")).toBe("application/x-www-form-urlencoded")
    const form = new URLSearchParams(call?.body)
    expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer")
    const [header = "", claims = "", signature = ""] = (form.get("assertion") ?? "").split(".")
    expect(decode(header)).toEqual({ alg: "RS256", typ: "JWT" })
    expect(decode(claims)).toEqual({
      iss: config.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: start.getTime() / 1000,
      exp: start.getTime() / 1000 + 3600,
    })
    const verified = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      keyPair.publicKey,
      Buffer.from(signature, "base64url"),
      new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(verified).toBe(true)
  })

  test("accepts a key whose line breaks arrive as the two characters backslash n", async () => {
    const { sender } = setup({ privateKey: privateKey.replaceAll("\n", "\\n") })

    expect(await sender.send({ token, data })).toEqual({ ok: true })
  })

  test("caches the access token until a minute before it expires", async () => {
    const { sender, tokenCalls, advance } = setup()

    await sender.send({ token, data })
    advance(3_500_000)
    await sender.send({ token, data })
    expect(tokenCalls()).toHaveLength(1)

    advance(60_000)
    await sender.send({ token, data })
    expect(tokenCalls()).toHaveLength(2)
  })

  test("a rejected token request fails the send without calling FCM", async () => {
    const { sender, sendCalls } = setup({ tokenAnswer: () => ({ kind: "http", status: 400 }) })

    expect(await sender.send({ token, data })).toEqual({ ok: false, reason: "rejected" })
    expect(sendCalls()).toHaveLength(0)
  })

  test("an unavailable token endpoint is unreachable", async () => {
    const { sender } = setup({ tokenAnswer: () => ({ kind: "http", status: 503 }) })

    expect(await sender.send({ token, data })).toEqual({ ok: false, reason: "unreachable" })
  })

  test("an unreadable private key is a rejection, never a throw", async () => {
    const { sender, calls } = setup({ privateKey: "not a key" })

    expect(await sender.send({ token, data })).toEqual({ ok: false, reason: "rejected" })
    expect(calls).toHaveLength(0)
  })
})

describe("createFcmPushSender request", () => {
  test("posts one data-only high priority message for the token with the bearer access token", async () => {
    const { sender, sendCalls } = setup()

    expect(await sender.send({ token, data })).toEqual({ ok: true })

    expect(sendCalls()).toHaveLength(1)
    const call = sendCalls()[0]
    expect(call?.url).toBe("https://fcm.googleapis.com/v1/projects/harness-test/messages:send")
    expect(call?.method).toBe("POST")
    expect(call?.headers.get("authorization")).toBe("Bearer access-token-1")
    expect(call?.headers.get("content-type")).toBe("application/json")
    expect(JSON.parse(call?.body ?? "")).toEqual({
      message: {
        token,
        data: { notificationId: "n1", type: "new_sign_in", deviceLabel: "Chrome on macOS" },
        android: { priority: "HIGH" },
      },
    })
  })

  test("sends both labels when a Device was logged out by another", async () => {
    const { sender, sendCalls } = setup()

    await sender.send({ token, data: { ...data, type: "device_logged_out", actorDeviceLabel: "Harness app on iPhone" } })

    const body: unknown = JSON.parse(sendCalls()[0]?.body ?? "")
    expect(body).toMatchObject({
      message: { data: { type: "device_logged_out", deviceLabel: "Chrome on macOS", actorDeviceLabel: "Harness app on iPhone" } },
    })
  })
})

describe("createFcmPushSender answers", () => {
  const unregistered = {
    kind: "http",
    status: 404,
    body: { error: { code: 404, status: "NOT_FOUND", details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" }] } },
  } as const
  const invalidToken = {
    kind: "http",
    status: 400,
    body: {
      error: {
        code: 400,
        status: "INVALID_ARGUMENT",
        details: [{ "@type": "type.googleapis.com/google.rpc.BadRequest", fieldViolations: [{ field: "message.token", description: "bad" }] }],
      },
    },
  } as const

  // `status` is the HTTP status FCM answered; there is none when it never answered.
  test.each([
    ["UNREGISTERED", unregistered, "unregistered", undefined],
    ["an invalid registration token", invalidToken, "unregistered", undefined],
    ["another invalid argument", { kind: "http", status: 400, body: { error: { status: "INVALID_ARGUMENT" } } }, "rejected", "400"],
    ["a permission error", { kind: "http", status: 403, body: { error: { status: "PERMISSION_DENIED" } } }, "rejected", "403"],
    ["a quota error", { kind: "http", status: 429, body: {} }, "unreachable", "429"],
    ["an FCM outage", { kind: "http", status: 503, body: {} }, "unreachable", "503"],
    ["a network error", { kind: "network" }, "unreachable", undefined],
    ["a slow answer", { kind: "slow" }, "timeout", undefined],
  ] as const)("maps %s to %s", async (_name, answer, reason, status) => {
    const { sender } = setup({ sendAnswer: () => answer })

    expect(await sender.send({ token, data })).toEqual({ ok: false, reason, ...(status === undefined ? {} : { status }) })
  })

  test("a 401 drops the cached access token so the next send signs in again", async () => {
    let unauthorised = true
    const { sender, tokenCalls } = setup({
      sendAnswer: () => {
        const answer: FakeFcmSendAnswer = unauthorised ? { kind: "http", status: 401, body: {} } : { kind: "ok" }
        unauthorised = false
        return answer
      },
    })

    expect(await sender.send({ token, data })).toEqual({ ok: false, reason: "rejected", status: "401" })
    expect(await sender.send({ token, data })).toEqual({ ok: true })
    expect(tokenCalls()).toHaveLength(2)
  })

  test("never logs the registration token, the private key or a device label", async () => {
    const failing = setup({ sendAnswer: () => ({ kind: "network" }) })
    const rejected = setup({ tokenAnswer: () => ({ kind: "http", status: 400 }) })

    await failing.sender.send({ token, data })
    await rejected.sender.send({ token, data })

    const output = JSON.stringify([...info.mock.calls, ...error.mock.calls])
    expect(output).not.toContain(token)
    expect(output).not.toContain("PRIVATE KEY")
    expect(output).not.toContain("Chrome on macOS")
    expect(output).not.toContain(config.clientEmail)
  })
})
