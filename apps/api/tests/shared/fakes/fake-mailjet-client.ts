import type { MailjetClient } from "../../../src/shared/mailjet-mailer"

// node-mailjet cannot target a local server (https is hardcoded, Bun ignores the axios proxy), so tests inject this client.
export type FakeMailjetBehaviour =
  | { readonly kind: "ok" }
  | { readonly kind: "status-error"; readonly errorCode: string }
  | { readonly kind: "http-error"; readonly status: number; readonly errorCode?: string }
  | { readonly kind: "network-error"; readonly code: string }
  | { readonly kind: "slow" }

export interface FakeMailjetCall {
  readonly resource: string
  readonly version: string
  readonly body: unknown
}

export const createFakeMailjetClient = (behaviour: FakeMailjetBehaviour) => {
  const calls: FakeMailjetCall[] = []
  const client: MailjetClient = {
    post: (resource, options) => ({
      request: (body) => {
        calls.push({ resource, version: options.version, body })
        switch (behaviour.kind) {
          case "ok":
            return Promise.resolve({ response: { status: 200 }, body: { Messages: [{ Status: "success" }] } })
          case "status-error":
            return Promise.resolve({
              response: { status: 200 },
              body: { Messages: [{ Status: "error", Errors: [{ ErrorCode: behaviour.errorCode, ErrorMessage: "private@example.com" }] }] },
            })
          case "http-error":
            return Promise.reject(
              Object.assign(new Error("Unsuccessful: private@example.com 123456"), {
                statusCode: behaviour.status,
                response: {
                  status: behaviour.status,
                  data: { Messages: [{ Status: "error", Errors: behaviour.errorCode ? [{ ErrorCode: behaviour.errorCode }] : [] }] },
                },
              }),
            )
          case "network-error":
            return Promise.reject(
              Object.assign(new Error("connect failed"), { code: behaviour.code, response: null, statusCode: null }),
            )
          case "slow":
            return new Promise(() => {})
        }
      },
    }),
  }
  return { client, calls }
}
