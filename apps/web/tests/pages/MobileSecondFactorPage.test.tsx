import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { redirectToApp } from "../../src/services/passkey-authentication"
import { fakeAssertion, fakeAssertionOnTheWire, installFakeCredentials, removeFakeCredentials } from "../support/fake-credentials"

// The browser leaving for the app's custom scheme is the one thing jsdom cannot show.
vi.mock("../../src/services/passkey-authentication", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/services/passkey-authentication")>()),
  redirectToApp: vi.fn(),
}))

type Handler = (request: Request) => Response | Promise<Response>

const optionsPath = "/api/v1/auth/second-factor/passkey/options"
const passkeyPath = "/api/v1/auth/second-factor/passkey"

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === optionsPath) return Response.json({ challenge: "abc" })
    if (pathname === passkeyPath) return Response.json({ handoffCode: "code-1" })
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const callsTo = (fetch: ReturnType<typeof stubApi>, path: string) => fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === path)

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

describe("MobileSecondFactorPage", () => {
  let credentials: ReturnType<typeof installFakeCredentials>

  beforeEach(() => {
    localStorage.clear()
    vi.mocked(redirectToApp).mockClear()
    credentials = installFakeCredentials()
  })
  afterEach(removeFakeCredentials)

  test("runs the passkey with handoff and sends the browser to the app with the code (AC11, D26)", async () => {
    const fetch = stubApi()
    renderAt("/second-factor/mobile#token=step-token")

    fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))

    await waitFor(() => expect(redirectToApp).toHaveBeenCalledWith("harness://second-factor?code=code-1"))
    expect(await callsTo(fetch, optionsPath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token" })
    expect(await callsTo(fetch, passkeyPath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token", response: fakeAssertionOnTheWire, handoff: true })
    expect(localStorage).toHaveLength(0)
  })

  test("clears the token from the address so it stays out of browser history, and still uses it", async () => {
    const fetch = stubApi()
    renderAt("/second-factor/mobile#token=step-token")

    expect(window.location.hash).toBe("")
    expect(window.location.pathname).toBe("/second-factor/mobile")
    fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))

    await waitFor(() => expect(redirectToApp).toHaveBeenCalledWith("harness://second-factor?code=code-1"))
    expect(await callsTo(fetch, optionsPath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token" })
  })

  test("is reachable while signed in", async () => {
    localStorage.setItem("harness.email", "ada@example.com")
    stubApi({ "/api/v1/users/me": () => Response.json({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null }) })
    renderAt("/second-factor/mobile#token=step-token")

    expect(screen.getByRole("button", { name: "Use your passkey" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/second-factor/mobile")
  })

  test("shows an error and no button when the link has no token", () => {
    stubApi()
    renderAt("/second-factor/mobile")

    expect(screen.getByRole("alert")).toHaveTextContent("This link is missing its sign-in token. Go back to the app and try again.")
    expect(screen.queryByRole("button", { name: "Use your passkey" })).not.toBeInTheDocument()
    expect(redirectToApp).not.toHaveBeenCalled()
  })

  test("never reads the token from the query string", () => {
    stubApi()
    renderAt("/second-factor/mobile?token=step-token")

    expect(screen.getByRole("alert")).toHaveTextContent("missing its sign-in token")
  })

  test("shows an error and does not redirect when the prompt is cancelled", async () => {
    stubApi()
    credentials.cancel()
    renderAt("/second-factor/mobile#token=step-token")

    fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("The passkey prompt was cancelled or failed")
    expect(redirectToApp).not.toHaveBeenCalled()
    credentials.get.mockResolvedValue(fakeAssertion)
    fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))
    await waitFor(() => expect(redirectToApp).toHaveBeenCalledWith("harness://second-factor?code=code-1"))
  })

  test("shows an error and does not redirect when the step has expired", async () => {
    stubApi({ [optionsPath]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    renderAt("/second-factor/mobile#token=step-token")

    fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Your sign-in timed out. Go back to the app and log in again.")
    expect(redirectToApp).not.toHaveBeenCalled()
  })

  test("shows the server's rejection and does not redirect", async () => {
    stubApi({ [passkeyPath]: () => Response.json({ code: "passkey_rejected" }, { status: 400 }) })
    renderAt("/second-factor/mobile#token=step-token")

    fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("This passkey was not accepted. Try again.")
    expect(redirectToApp).not.toHaveBeenCalled()
  })
})
