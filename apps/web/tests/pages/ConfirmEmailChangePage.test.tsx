import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { installFakeBroadcastChannel, sendLink } from "../support/fake-broadcast-channel"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const emailPath = "/api/v1/users/me/email"
const verifyPath = "/api/v1/users/me/email/verify"
const resendPath = "/api/v1/users/me/email/resend"

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === emailPath) return new Response(null, { status: 204 })
    if (pathname === mePath) return Response.json({ email: "ada@example.com" })
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const callsTo = (fetch: ReturnType<typeof stubApi>, path: string) =>
  fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === path)

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

// Requests the change through the real page so the pending change is in memory, like a User would arrive.
const reachConfirm = async (target = "new@example.com") => {
  renderAt("/account/email")
  fireEvent.change(screen.getByLabelText("New email"), { target: { value: target } })
  fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old password" } })
  fireEvent.click(screen.getByRole("button", { name: "Send code" }))
  await screen.findByRole("heading", { name: "Check your email" })
}

const codeInput = () => screen.getByLabelText("Verification code")
const verifyButton = () => screen.getByRole("button", { name: "Verify" })
const resendButton = () => screen.getByRole("button", { name: /^Resend code/ })
const typeCode = (code: string) => fireEvent.change(codeInput(), { target: { value: code } })
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("ConfirmEmailChangePage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the new email, the code field and a Verify that enables only with six digits", async () => {
    const fetch = stubApi({ [verifyPath]: () => Response.json({ email: "new@example.com" }) })
    await reachConfirm()

    expect(screen.getByText("new@example.com")).toBeInTheDocument()
    expect(document.querySelectorAll(".code-box")).toHaveLength(6)
    expect(codeInput()).toHaveFocus()
    expect(verifyButton()).toHaveAttribute("aria-disabled", "true")

    typeCode("48297")
    expect(verifyButton()).toHaveAttribute("aria-disabled", "true")
    typeCode("482971")
    await flush()

    expect(verifyButton()).toHaveAttribute("aria-disabled", "false")
    expect(callsTo(fetch, verifyPath)).toHaveLength(0)
  })

  test("sends the code, stores the new email and shows the signed-in page with Email changed announced", async () => {
    const fetch = stubApi({ [verifyPath]: () => Response.json({ email: "new@example.com" }) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByText("Email changed")).toHaveAttribute("role", "status")
    expect(window.location.pathname).toBe("/settings")
    expect(screen.getByText("new@example.com")).toHaveClass("mono")
    expect(localStorage.getItem("harness.email")).toBe("new@example.com")
    const request = callsTo(fetch, verifyPath)[0]?.[0]
    expect(await request?.clone().json()).toEqual({ code: "482971" })
  })

  test("shows Incorrect code under the boxes on a 400 incorrect_code and keeps the session email", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByText("Incorrect code")).toHaveAttribute("role", "alert")
    expect(codeInput()).toHaveAccessibleDescription("Incorrect code")
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("shows the expiry message under the boxes on a 400 code_expired and keeps the session email", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByText("This code has expired, send a new one")).toHaveAttribute("role", "alert")
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("shows the taken message on a 409 email_taken and keeps the old email", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "email_taken" }, { status: 409 }) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("An account already exists with this email")
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test.each([
    ["a transport error", () => Promise.reject(new TypeError("network down"))],
    ["a 500", async () => Response.json({ code: "internal_error" }, { status: 500 })],
    ["an unparsable body", async () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })],
  ])("shows the generic message in the error banner on %s", async (_name, handler) => {
    stubApi({ [verifyPath]: handler })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("goes to Log in with the expiry message on a 401 session_expired", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
  })

  test("goes to Log in with no notice on a 401 unauthenticated", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows the inline spinner on Verify while the request is pending", async () => {
    stubApi({ [verifyPath]: () => new Promise<Response>(() => {}) })
    await reachConfirm()
    typeCode("482971")

    fireEvent.click(verifyButton())

    await waitFor(() => expect(verifyButton()).toHaveAttribute("aria-busy", "true"))
    expect(verifyButton().querySelector("[data-spinner]")).not.toBeNull()
  })

  test("Back clears the pending change and shows the signed-in page with the old email", async () => {
    stubApi()
    await reachConfirm()

    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.queryByText("new@example.com")).not.toBeInTheDocument()
    expect(window.location.pathname).toBe("/settings")
  })

  test("leaving by the browser Back button also cancels the pending change", async () => {
    stubApi()
    await reachConfirm()

    act(() => {
      window.history.replaceState(null, "", "/account/email")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    act(() => {
      window.history.replaceState(null, "", "/account/email/verify")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })

    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/notifications")
  })

  test("starting another change replaces the pending email shown", async () => {
    stubApi()
    await reachConfirm("first@example.com")
    expect(screen.getByText("first@example.com")).toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, "", "/account/email")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    fireEvent.change(await screen.findByLabelText("New email"), { target: { value: "second@example.com" } })
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old password" } })
    fireEvent.click(screen.getByRole("button", { name: "Send code" }))

    await screen.findByRole("heading", { name: "Check your email" })
    expect(screen.getByText("second@example.com")).toBeInTheDocument()
    expect(screen.queryByText("first@example.com")).not.toBeInTheDocument()
  })

  test("a fresh render on the verify page (refresh) lands on the Notifications page", () => {
    stubApi()

    renderAt("/account/email/verify")

    expect(screen.getByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/notifications")
  })
})

describe("ConfirmEmailChangePage resend", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("disables Resend code for 60 seconds on entry and counts down", async () => {
    stubApi()
    await reachConfirm()

    expect(resendButton()).toHaveTextContent("Resend code in 1:00")
    expect(resendButton()).toHaveAttribute("aria-disabled", "true")

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(resendButton()).toHaveTextContent("Resend code in 0:30")

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(resendButton()).toHaveTextContent("Resend code")
    expect(resendButton()).not.toHaveTextContent("in ")
    expect(resendButton()).toHaveAttribute("aria-disabled", "false")
  })

  test("sends a new code on Resend and starts the 60 second cooldown again", async () => {
    const fetch = stubApi({ [resendPath]: () => new Response(null, { status: 204 }) })
    await reachConfirm()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    typeCode("482971")

    fireEvent.click(resendButton())

    await waitFor(() => expect(codeInput()).toHaveValue(""))
    expect(callsTo(fetch, resendPath)).toHaveLength(1)
    expect(resendButton()).toHaveTextContent("Resend code in 1:00")
  })

  test("shows the throttle message in the error banner when the resend answers 429", async () => {
    stubApi({ [resendPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    await reachConfirm()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    fireEvent.click(resendButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
  })
})

describe("ConfirmEmailChangePage with a code link from another tab", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    installFakeBroadcastChannel()
  })

  test("replaces the typed code with the link's code, acks, and sends nothing", async () => {
    const fetch = stubApi()
    await reachConfirm()
    typeCode("111")

    const replies = sendLink({ kind: "app", link: { kind: "confirmEmail", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))
    await flush()

    expect(replies).toEqual([{ type: "ack" }])
    expect(callsTo(fetch, verifyPath)).toHaveLength(0)
  })

  test("shows the same error for a wrong prefilled code as for a typed one", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachConfirm()
    sendLink({ kind: "app", link: { kind: "confirmEmail", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))

    fireEvent.click(verifyButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect code")
  })

  test("ignores a link of another flow: no change, no ack", async () => {
    stubApi()
    await reachConfirm()
    typeCode("111")

    const replies = sendLink({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
    await flush()

    expect(codeInput()).toHaveValue("111")
    expect(replies).toEqual([])
  })
})
