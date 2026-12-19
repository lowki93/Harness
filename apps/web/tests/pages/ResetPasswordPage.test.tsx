import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { installFakeBroadcastChannel, sendLink } from "../support/fake-broadcast-channel"
import { navigate } from "../../src/services/router"

type Handler = (request: Request) => Response | Promise<Response>

const requestPath = "/api/v1/auth/password-reset"
const confirmPath = "/api/v1/auth/password-reset/confirm"

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === requestPath) return Response.json({ resetToken: "reset-123" }, { status: 202 })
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

const codeInput = () => screen.getByLabelText("Verification code")
const passwordInput = () => screen.getByLabelText("New password")
const resetButton = () => screen.getByRole("button", { name: "Reset password" })
const resendButton = () => screen.getByRole("button", { name: /^Resend code/ })
const typeCode = (code: string) => fireEvent.change(codeInput(), { target: { value: code } })
const typePassword = (value: string) => fireEvent.change(passwordInput(), { target: { value } })

// Goes through the real Reset your password page so the pending reset is in memory, like a visitor would arrive.
const reachChoosePassword = async () => {
  renderAt("/password-reset")
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
  fireEvent.click(screen.getByRole("button", { name: "Send code" }))
  await screen.findByRole("heading", { name: "Choose a new password" })
}

const fill = () => {
  typeCode("482971")
  typePassword("correct horse")
}

// Lets any request the page wrongly sent reach the stub before the test counts calls.
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("ResetPasswordPage", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test("shows the title, the generic text, six code boxes, a labelled password, a disabled Reset password, Resend code and the back link", async () => {
    stubApi()
    await reachChoosePassword()

    expect(screen.getByRole("heading", { level: 1, name: "Choose a new password" })).toBeInTheDocument()
    expect(screen.getByText("If an account exists for", { exact: false })).toHaveTextContent(
      "If an account exists for ada@example.com, we sent a code",
    )
    expect(document.querySelectorAll(".code-box")).toHaveLength(6)
    expect(codeInput()).toHaveFocus()
    expect(passwordInput()).toHaveAccessibleDescription("8 to 128 characters")
    expect(resetButton()).toHaveAttribute("aria-disabled", "true")
    expect(resendButton()).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back to log in" })).toHaveAttribute("href", "/login")
  })

  test("shows and hides the new password", async () => {
    stubApi()
    await reachChoosePassword()

    expect(passwordInput()).toHaveAttribute("type", "password")
    fireEvent.click(screen.getByRole("button", { name: "Show new password" }))
    expect(passwordInput()).toHaveAttribute("type", "text")
    fireEvent.click(screen.getByRole("button", { name: "Hide new password" }))
    expect(passwordInput()).toHaveAttribute("type", "password")
  })

  test.each([
    ["a short code", "48297", "correct horse"],
    ["a short password", "482971", "short"],
    ["a 129-character password", "482971", "a".repeat(129)],
  ] as const)("keeps Reset password disabled and sends nothing with %s", async (_name, code, password) => {
    const fetch = stubApi()
    await reachChoosePassword()

    typeCode(code)
    typePassword(password)
    expect(resetButton()).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(resetButton())
    await flush()

    expect(callsTo(fetch, confirmPath)).toHaveLength(0)
  })

  test("shows the password rule error on blur and clears it once the password fits", async () => {
    stubApi()
    await reachChoosePassword()

    typePassword("short")
    expect(screen.queryByText("Password must be 8 to 128 characters")).not.toBeInTheDocument()
    fireEvent.blur(passwordInput())
    expect(screen.getByText("Password must be 8 to 128 characters")).toBeInTheDocument()
    typePassword("correct horse")
    expect(screen.queryByText("Password must be 8 to 128 characters")).not.toBeInTheDocument()
  })

  test("enables Reset password with six digits and a valid password", async () => {
    stubApi()
    await reachChoosePassword()

    fill()

    expect(resetButton()).not.toHaveAttribute("aria-disabled", "true")
  })

  test("goes to Log in with Password changed, log in when the User has passkeys and no session was created (AC16)", async () => {
    stubApi({ [confirmPath]: () => new Response(null, { status: 204 }) })
    await reachChoosePassword()
    fill()

    fireEvent.click(resetButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
    expect(screen.getByRole("alert")).toHaveTextContent("Your password was changed. Log in to continue.")
    expect(localStorage).toHaveLength(0)
  })

  test("posts the token, the code and the password and lands on the Notifications page on a 200", async () => {
    const fetch = stubApi({ [confirmPath]: () => Response.json({ token: "secret", email: "ada@example.com" }) })
    await reachChoosePassword()

    fill()
    fireEvent.click(resetButton())

    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(await callsTo(fetch, confirmPath)[0]?.[0].json()).toEqual({
      resetToken: "reset-123",
      code: "482971",
      newPassword: "correct horse",
    })
    await waitFor(() => expect(window.location.pathname).toBe("/notifications"))
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("shows Incorrect code under the boxes and keeps the password after incorrect_code", async () => {
    stubApi({ [confirmPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachChoosePassword()

    fill()
    fireEvent.click(resetButton())

    expect(await screen.findByText("Incorrect code")).toBeInTheDocument()
    expect(codeInput()).toHaveAccessibleDescription("Incorrect code")
    expect(passwordInput()).toHaveValue("correct horse")
    expect(window.location.pathname).toBe("/password-reset/confirm")
  })

  test("shows the expiry message under the boxes after code_expired", async () => {
    stubApi({ [confirmPath]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    await reachChoosePassword()

    fill()
    fireEvent.click(resetButton())

    expect(await screen.findByText("This code has expired, send a new one")).toBeInTheDocument()
    expect(passwordInput()).toHaveValue("correct horse")
  })

  test("shows the throttle message in the banner after a 429", async () => {
    stubApi({ [confirmPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    await reachChoosePassword()

    fill()
    fireEvent.click(resetButton())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Too many attempts, try again later")
    expect(alert).toHaveClass("error-banner")
    expect(passwordInput()).toHaveValue("correct horse")
  })

  test.each([
    ["a transport failure", () => Promise.reject(new TypeError("network down"))],
    ["a 500", () => Response.json({ code: "internal_error" }, { status: 500 })],
    ["an undecodable success", () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })],
  ] as const)("shows Something went wrong in the banner and stays put after %s", async (_name, respond) => {
    stubApi({ [confirmPath]: respond })
    await reachChoosePassword()

    fill()
    fireEvent.click(resetButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(window.location.pathname).toBe("/password-reset/confirm")
    expect(codeInput()).toHaveValue("482971")
  })

  test("clears the code error as soon as the code is edited", async () => {
    stubApi({ [confirmPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachChoosePassword()
    fill()
    fireEvent.click(resetButton())
    await screen.findByText("Incorrect code")

    typeCode("48297")

    expect(screen.queryByText("Incorrect code")).not.toBeInTheDocument()
  })

  test("Back to log in drops the pending reset", async () => {
    stubApi()
    await reachChoosePassword()

    fireEvent.click(screen.getByRole("link", { name: "Back to log in" }))
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument()
    act(() => navigate("/password-reset/confirm"))

    expect(window.location.pathname).toBe("/login")
  })

  test("Back to log in on Reset your password drops the pending reset too", async () => {
    stubApi()
    await reachChoosePassword()

    act(() => navigate("/password-reset"))
    fireEvent.click(screen.getByRole("link", { name: "Back to log in" }))
    act(() => navigate("/password-reset/confirm"))

    expect(window.location.pathname).toBe("/login")
  })

  test("a refresh on Choose a new password lands on Log in", () => {
    stubApi()
    renderAt("/password-reset/confirm")

    expect(window.location.pathname).toBe("/login")
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument()
  })
})

describe("ResetPasswordPage resend countdown", () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const advance = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds))

  const reachFake = async () => {
    renderAt("/password-reset")
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
    fireEvent.click(screen.getByRole("button", { name: "Send code" }))
    await advance(10)
    expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeInTheDocument()
  }

  test("counts down from 1:00 and enables Resend code after 60 seconds", async () => {
    stubApi()
    await reachFake()

    expect(resendButton()).toBeDisabled()
    expect(resendButton()).toHaveTextContent("Resend code in 1:00")
    await advance(18_000)
    expect(resendButton()).toHaveTextContent("Resend code in 0:42")
    await advance(42_000)
    expect(resendButton()).toBeEnabled()
    expect(resendButton()).toHaveTextContent("Resend code")
    expect(resendButton()).not.toHaveTextContent("in")
  })

  test("resend calls the request route again, replaces the token, restarts the countdown and clears the code", async () => {
    let issued = 0
    const fetch = stubApi({ [requestPath]: () => Response.json({ resetToken: `reset-${++issued}` }, { status: 202 }) })
    await reachFake()
    await advance(60_000)
    typeCode("482971")
    typePassword("correct horse")

    fireEvent.click(resendButton())
    await advance(10)

    expect(callsTo(fetch, requestPath)).toHaveLength(2)
    expect(await callsTo(fetch, requestPath)[1]?.[0].json()).toEqual({ email: "ada@example.com" })
    expect(resendButton()).toBeDisabled()
    expect(resendButton()).toHaveTextContent("Resend code in 1:00")
    expect(codeInput()).toHaveValue("")
    expect(passwordInput()).toHaveValue("correct horse")

    typeCode("111111")
    fireEvent.click(resetButton())
    await advance(10)
    expect(await callsTo(fetch, confirmPath)[0]?.[0].json()).toMatchObject({ resetToken: "reset-2" })
  })

  test("shows the throttle message in the banner when the resend is a 429", async () => {
    let calls = 0
    stubApi({
      [requestPath]: () =>
        ++calls === 1 ? Response.json({ resetToken: "reset-1" }, { status: 202 }) : Response.json({ code: "too_many_attempts" }, { status: 429 }),
    })
    await reachFake()
    await advance(60_000)

    fireEvent.click(resendButton())
    await advance(10)

    expect(screen.getByRole("alert")).toHaveTextContent("Too many attempts, try again later")
    expect(resendButton()).toBeEnabled()
  })

  test("announces the countdown only when it starts and when it ends", async () => {
    stubApi()
    await reachFake()

    const status = () => screen.getByText(/new code/i, { selector: "[role='status']" }).textContent
    const started = status()
    await advance(18_000)
    expect(status()).toBe(started)
    await advance(42_000)
    expect(status()).not.toBe(started)
  })
})

describe("ResetPasswordPage with a code link from another tab", () => {
  beforeEach(() => {
    installFakeBroadcastChannel()
  })

  test("replaces the typed code, keeps the password, acks, and sends nothing", async () => {
    const fetch = stubApi()
    await reachChoosePassword()
    typeCode("111")
    typePassword("correct horse")

    const replies = sendLink({ kind: "auth", link: { kind: "resetPassword", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))
    await flush()

    expect(passwordInput()).toHaveValue("correct horse")
    expect(replies).toEqual([{ type: "ack" }])
    expect(callsTo(fetch, confirmPath)).toHaveLength(0)
  })

  test("shows the same error for a wrong prefilled code as for a typed one", async () => {
    stubApi({ [confirmPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachChoosePassword()
    typePassword("correct horse")
    sendLink({ kind: "auth", link: { kind: "resetPassword", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))

    fireEvent.click(resetButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect code")
  })

  test("a pending reset tab that is on Reset your password goes to the code page, fills the code and acks", async () => {
    stubApi()
    await reachChoosePassword()
    act(() => navigate("/password-reset"))
    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeInTheDocument()

    const replies = sendLink({ kind: "auth", link: { kind: "resetPassword", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))
    await flush()

    expect(window.location.pathname).toBe("/password-reset/confirm")
    expect(replies).toEqual([{ type: "ack" }])
  })

  test("ignores a link of another flow: no change, no ack", async () => {
    stubApi()
    await reachChoosePassword()
    typeCode("111")

    const replies = sendLink({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
    await flush()

    expect(codeInput()).toHaveValue("111")
    expect(replies).toEqual([])
  })
})
