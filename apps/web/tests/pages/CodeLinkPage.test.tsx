import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { type FakeBroadcastChannel, installFakeBroadcastChannel } from "../support/fake-broadcast-channel"

const sentToOtherTab = "Code sent to your other Harness tab. Switch back to it."
const fallback = "Open this link on the device where you asked for the code, or type the code there."

const stubApi = () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const pathname = new URL(request.url).pathname
      if (pathname === "/api/health") return Response.json({ status: "ok" })
      if (pathname === "/api/v1/users/me") return Response.json({ email: "ada@example.com" })
      return new Response("not stubbed", { status: 500 })
    }),
  )
}

const renderAt = (url: string) => {
  window.history.replaceState(null, "", url)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

// The pending tab, played by the test: it listens on the channel and answers when it wants to.
const otherTab = (channels: typeof FakeBroadcastChannel, { acks }: { acks: boolean }) => {
  const channel = new channels("harness-code-link")
  const received: unknown[] = []
  channel.onmessage = (event) => {
    received.push(event.data)
    if (acks) channel.postMessage({ type: "ack" })
  }
  return received
}

const elapse = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms))

describe("CodeLinkPage", () => {
  let channels: typeof FakeBroadcastChannel

  beforeEach(() => {
    localStorage.clear()
    channels = installFakeBroadcastChannel()
    stubApi()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("posts the link on the channel, clears the hash and says the code went to the other tab once it acks", async () => {
    const received = otherTab(channels, { acks: true })
    renderAt("/code-link/verify#482971")
    await elapse(0)

    expect(received).toEqual([{ type: "link", link: { kind: "auth", link: { kind: "verifyEmail", code: "482971" } } }])
    expect(window.location.hash).toBe("")
    expect(window.location.pathname).toBe("/code-link/verify")
    expect(screen.getByText(sentToOtherTab)).toBeInTheDocument()

    await elapse(1000)
    expect(screen.getByText(sentToOtherTab)).toBeInTheDocument()
    expect(screen.queryByText(fallback)).not.toBeInTheDocument()
  })

  test.each([
    ["/code-link/reset#000123", { kind: "auth", link: { kind: "resetPassword", code: "000123" } }],
    ["/code-link/email-change#482971", { kind: "app", link: { kind: "confirmEmail", code: "482971" } }],
  ])("relays %s", async (url, link) => {
    const received = otherTab(channels, { acks: true })
    renderAt(url)
    await elapse(0)

    expect(received).toEqual([{ type: "link", link }])
    expect(screen.getByText(sentToOtherTab)).toBeInTheDocument()
  })

  test("lands on Log in with the notice when nobody acks within 500 ms", async () => {
    otherTab(channels, { acks: false })
    renderAt("/code-link/verify#482971")
    await elapse(499)
    expect(screen.queryByText(fallback)).not.toBeInTheDocument()

    await elapse(1)
    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByText(fallback)).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("lands on home with the notice when signed in and nobody acks", async () => {
    localStorage.setItem("harness.email", "ada@example.com")
    renderAt("/code-link/email-change#482971")
    await elapse(500)

    expect(window.location.pathname).toBe("/settings")
    expect(screen.getByText(fallback)).toBeInTheDocument()
  })

  test("takes the fallback at once, posting nothing, when the code is not exactly 6 digits", async () => {
    const received = otherTab(channels, { acks: true })
    renderAt("/code-link/verify#4829")
    await elapse(0)

    expect(received).toEqual([])
    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByText(fallback)).toBeInTheDocument()
    expect(window.location.hash).toBe("")
  })
})
