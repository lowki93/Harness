// Fake `fetch` standing in for the Mailjet REST API; tests inject it through the mailer's `fetch` option.
export type FakeMailjetBehaviour =
  | { readonly kind: "ok" }
  | { readonly kind: "status-error"; readonly errorCode: string }
  | { readonly kind: "http-error"; readonly status: number; readonly errorCode?: string }
  | { readonly kind: "network-error"; readonly code: string }
  | { readonly kind: "slow" }

export interface FakeMailjetCall {
  readonly url: string
  readonly method: string | undefined
  readonly headers: Record<string, string>
  readonly body: unknown
}

export const createFakeMailjetFetch = (behaviour: FakeMailjetBehaviour) => {
  const calls: FakeMailjetCall[] = []
  const fetchFake = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(input),
      method: init?.method,
      headers: init?.headers as Record<string, string>,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    })
    switch (behaviour.kind) {
      case "ok":
        // MessageID is above 2^53, as Mailjet's are: written raw so the digits survive.
        return Promise.resolve(
          new Response(
            `{"Messages":[{"Status":"success","To":[{"Email":"private@example.com","MessageUUID":"1ab23cd4-e567-8901-f234-56789abcdef0","MessageID":1152921510343571123,"MessageHref":"https://api.mailjet.com/v3/REST/message/1152921510343571123"}]}]}`,
            { headers: { "Content-Type": "application/json" } },
          ),
        )
      case "status-error":
        return Promise.resolve(
          Response.json({ Messages: [{ Status: "error", Errors: [{ ErrorCode: behaviour.errorCode, ErrorMessage: "private@example.com" }] }] }),
        )
      case "http-error":
        return Promise.resolve(
          Response.json(
            { Messages: [{ Status: "error", Errors: behaviour.errorCode ? [{ ErrorCode: behaviour.errorCode, ErrorMessage: "private@example.com 123456" }] : [] }] },
            { status: behaviour.status },
          ),
        )
      case "network-error":
        return Promise.reject(Object.assign(new TypeError("connect failed private@example.com"), { code: behaviour.code }))
      case "slow":
        return new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))
        })
    }
  }
  return { fetch: fetchFake as typeof fetch, calls }
}
