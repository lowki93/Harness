// Fake `fetch` standing in for Strava's OAuth endpoints; tests inject it through the adapter's `fetch` option. No real network.
export type FakeStravaAnswer =
  | { readonly kind: "ok"; readonly body?: unknown }
  | { readonly kind: "http"; readonly status: number; readonly body?: unknown }
  | { readonly kind: "network" }
  | { readonly kind: "slow" }

export interface FakeStravaCall {
  readonly url: string
  readonly method: string | undefined
  readonly headers: Headers
  readonly body: string
}

export const createFakeStravaFetch = (answer: (call: FakeStravaCall) => FakeStravaAnswer) => {
  const calls: FakeStravaCall[] = []

  const fetchFake = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const body = typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : ""
    const call: FakeStravaCall = { url: String(input), method: init?.method, headers: new Headers(init?.headers), body }
    calls.push(call)
    const next = answer(call)
    switch (next.kind) {
      case "ok":
        return Promise.resolve(Response.json(next.body ?? {}))
      case "http":
        return Promise.resolve(Response.json(next.body ?? {}, { status: next.status }))
      case "network":
        return Promise.reject(new TypeError("connect failed"))
      case "slow":
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))
        })
    }
  }

  return { fetch: fetchFake as typeof fetch, calls }
}
