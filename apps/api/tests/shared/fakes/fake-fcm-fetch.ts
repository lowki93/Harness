// Fake `fetch` standing in for Google's OAuth token endpoint and the FCM HTTP v1 send endpoint; tests inject it through
// the sender's `fetch` option. No real network.
export type FakeFcmSendAnswer =
  | { readonly kind: "ok" }
  | { readonly kind: "http"; readonly status: number; readonly body?: unknown }
  | { readonly kind: "network" }
  | { readonly kind: "slow" }

export type FakeFcmTokenAnswer =
  | { readonly kind: "ok"; readonly expiresIn: number }
  | { readonly kind: "http"; readonly status: number }

export interface FakeFcmCall {
  readonly url: string
  readonly method: string | undefined
  readonly headers: Headers
  readonly body: string
}

export const TokenUrl = "https://oauth2.googleapis.com/token"

export const createFakeFcmFetch = (
  options: {
    // The answer for a registration token; default ok.
    readonly sendAnswer?: (token: string) => FakeFcmSendAnswer
    readonly tokenAnswer?: () => FakeFcmTokenAnswer
  } = {},
) => {
  const { sendAnswer = () => ({ kind: "ok" }), tokenAnswer = () => ({ kind: "ok", expiresIn: 3600 }) } = options
  const calls: FakeFcmCall[] = []
  let issued = 0

  const answerToken = () => {
    const answer = tokenAnswer()
    if (answer.kind === "http") return Promise.resolve(Response.json({ error: "invalid_grant" }, { status: answer.status }))
    issued += 1
    return Promise.resolve(Response.json({ access_token: `access-token-${issued}`, expires_in: answer.expiresIn, token_type: "Bearer" }))
  }

  const answerSend = (body: string, init: RequestInit | undefined) => {
    const parsed: unknown = JSON.parse(body)
    const token = readToken(parsed)
    const answer = sendAnswer(token)
    switch (answer.kind) {
      case "ok":
        return Promise.resolve(Response.json({ name: "projects/harness-test/messages/0:1" }))
      case "http":
        return Promise.resolve(Response.json(answer.body ?? {}, { status: answer.status }))
      case "network":
        return Promise.reject(new TypeError(`connect failed ${token}`))
      case "slow":
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))
        })
    }
  }

  const fetchFake = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    const body = typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : ""
    calls.push({ url, method: init?.method, headers: new Headers(init?.headers), body })
    return url === TokenUrl ? answerToken() : answerSend(body, init)
  }

  return {
    fetch: fetchFake as typeof fetch,
    calls,
    tokenCalls: () => calls.filter((call) => call.url === TokenUrl),
    sendCalls: () => calls.filter((call) => call.url !== TokenUrl),
  }
}

const readToken = (parsed: unknown): string => {
  if (typeof parsed !== "object" || parsed === null || !("message" in parsed)) throw new Error("unexpected FCM body")
  const message = parsed.message
  if (typeof message !== "object" || message === null || !("token" in message) || typeof message.token !== "string") {
    throw new Error("unexpected FCM message")
  }
  return message.token
}
