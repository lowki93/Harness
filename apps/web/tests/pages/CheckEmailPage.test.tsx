import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { installFakeBroadcastChannel, sendLink } from "../support/fake-broadcast-channel"

type Handler = (request: Request) => Response | Promise<Response>

const signUpPath = "/api/v1/auth/sign-up"
const verifyPath = "/api/v1/auth/verify"
const resendPath = "/api/v1/auth/verification/resend"

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    if (pathname === signUpPath && !handlers[pathname]) {
      return Response.json({ verificationToken: "token-123", email: "ada@example.com" }, { status: 201 })
    }
    const handler = handlers[pathname]
    if (handler) return handler(request)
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

// Signs up through the real page so the pending verification is in memory, like a visitor would arrive.
const reachCheckEmail = async () => {
  renderAt("/signup")
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "correct horse" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }))
  await screen.findByRole("heading", { name: "Check your email" })
}

const codeInput = () => screen.getByLabelText("Verification code")
const verifyButton = () => screen.getByRole("button", { name: "Verify" })
const resendButton = () => screen.getByRole("button", { name: /^Resend code/ })
const typeCode = (code: string) => fireEvent.change(codeInput(), { target: { value: code } })
const countdownStatus = () => screen.getByText(/new code/i, { selector: "[role='status']" })

// Lets any request the page wrongly sent reach the stub before the test counts calls.
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("CheckEmailPage", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test("shows the title, six boxes with focus on the first, the hint, a disabled Verify, Resend code and the back link", async () => {
    stubApi()
    await reachCheckEmail()

    expect(screen.getByRole("heading", { level: 1, name: "Check your email" })).toBeInTheDocument()
    expect(document.querySelectorAll(".code-box")).toHaveLength(6)
    expect(codeInput()).toHaveFocus()
    expect(document.querySelector<HTMLElement>(".code-box")?.dataset.active).toBe("true")
    expect(codeInput()).toHaveAccessibleDescription("Valid for 15 minutes")
    expect(verifyButton()).toHaveAttribute("aria-disabled", "true")
    expect(resendButton()).toBeInTheDocument()
    expect(screen.getByText("Wrong email?", { exact: false })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back to log in" })).toHaveAttribute("href", "/login")
  })

  test("enables Verify only with six digits and sends nothing until it is clicked", async () => {
    const fetch = stubApi({ [verifyPath]: () => Response.json({ token: "secret", email: "ada@example.com" }) })
    await reachCheckEmail()

    typeCode("48297")
    expect(verifyButton()).toHaveAttribute("aria-disabled", "true")
    typeCode("482971")
    await flush()

    expect(verifyButton()).toHaveAttribute("aria-disabled", "false")
    expect(callsTo(fetch, verifyPath)).toHaveLength(0)
  })

  test("verifies the code and lands on the Notifications page, storing the email as log in does", async () => {
    const fetch = stubApi({ [verifyPath]: () => Response.json({ token: "secret", email: "ada@example.com" }) })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    await waitFor(() => expect(window.location.pathname).toBe("/notifications"))
    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
    expect(localStorage).toHaveLength(1)
    expect(await callsTo(fetch, verifyPath)[0]?.[0].json()).toEqual({ verificationToken: "token-123", code: "482971" })
  })

  test("shows Incorrect code under the boxes and marks the input invalid", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Incorrect code")
    expect(alert).toHaveClass("field-error")
    expect(codeInput()).toBeInvalid()
    expect(window.location.pathname).toBe("/verify")
  })

  test("clears the error once the code is edited", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachCheckEmail()
    typeCode("482971")
    fireEvent.click(verifyButton())
    await screen.findByRole("alert")

    typeCode("48297")

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(codeInput()).toBeValid()
  })

  test("shows This code has expired, send a new one on code_expired", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("This code has expired, send a new one")
  })

  test("shows Too many attempts in the banner on a 429 from verify", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Too many attempts, try again later")
    expect(alert).toHaveClass("error-banner")
  })

  test.each([
    ["a transport failure", () => Promise.reject(new TypeError("network down"))],
    ["a 500", () => Response.json({ code: "internal_error" }, { status: 500 })],
    ["an undecodable success", () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } })],
  ] as const)("shows Something went wrong in the banner and stays on /verify after %s on verify", async (_name, respond) => {
    stubApi({ [verifyPath]: respond })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Something went wrong, try again later")
    expect(alert).toHaveClass("error-banner")
    expect(window.location.pathname).toBe("/verify")
    expect(codeInput()).toHaveValue("482971")
  })

  test("keeps the Verify label with the busy spinner while sending", async () => {
    stubApi({ [verifyPath]: () => new Promise<Response>(() => {}) })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    await waitFor(() => expect(verifyButton()).toHaveAttribute("aria-busy", "true"))
    expect(verifyButton()).toHaveAttribute("aria-disabled", "true")
    expect(verifyButton().querySelector("[data-spinner]")).not.toBeNull()
  })

  test("a 401 on verify clears the pending verification and shows /login with no banner", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    await reachCheckEmail()

    typeCode("482971")
    fireEvent.click(verifyButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("Back to log in shows /login, sends no request and forgets the pending verification", async () => {
    const fetch = stubApi()
    await reachCheckEmail()
    const before = fetch.mock.calls.length

    fireEvent.click(screen.getByRole("link", { name: "Back to log in" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
    expect(fetch.mock.calls.length).toBe(before)

    act(() => {
      window.history.pushState(null, "", "/verify")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("a fresh render at /verify with no pending verification (refresh) shows /login", async () => {
    stubApi()

    renderAt("/verify")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("sizes the code boxes through tokens only", () => {
    const fieldCss = readFileSync(join(import.meta.dirname, "../../src/styles/field.css"), "utf8")
    const rules = fieldCss.slice(fieldCss.indexOf(".code-field"))

    expect(rules).toContain("height: var(--size-code-box)")
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(rules).not.toMatch(/\d(px|rem|em)\b/)
  })

  test("centres the code boxes and draws no outline around the row or the field", () => {
    const fieldCss = readFileSync(join(import.meta.dirname, "../../src/styles/field.css"), "utf8")
    const rules = [...fieldCss.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, selector = "", body = ""]) => ({
      selector: selector.trim(),
      body,
    }))
    const groupRules = rules.filter(({ selector }) => /\.code-(boxes|field)\b/.test(selector))

    expect(groupRules.length).toBeGreaterThan(0)
    expect(groupRules.filter(({ body }) => /\boutline\b/.test(body))).toEqual([])
    const boxes = rules.find(({ selector }) => selector === ".code-boxes")
    expect(boxes?.body).toMatch(/justify-content:\s*center/)
  })
})

describe("CheckEmailPage resend countdown", () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const advance = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds))

  const reachFake = async () => {
    renderAt("/signup")
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "correct horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }))
    await advance(10)
    expect(screen.getByRole("heading", { name: "Check your email" })).toBeInTheDocument()
  }

  test("counts down from 1:00 on entry and enables Resend code after 60 seconds", async () => {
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

  test("resends on a 204, restarts the countdown and clears the entered code", async () => {
    const fetch = stubApi({ [resendPath]: () => new Response(null, { status: 204 }) })
    await reachFake()
    await advance(60_000)
    typeCode("482971")

    fireEvent.click(resendButton())
    await advance(10)

    expect(await callsTo(fetch, resendPath)[0]?.[0].json()).toEqual({ verificationToken: "token-123" })
    expect(resendButton()).toBeDisabled()
    expect(resendButton()).toHaveTextContent("Resend code in 1:00")
    expect(codeInput()).toHaveValue("")
    await advance(60_000)
    expect(resendButton()).toBeEnabled()
  })

  test("announces the countdown only when it starts and when it ends, never every second", async () => {
    stubApi()
    await reachFake()

    const started = countdownStatus().textContent
    await advance(18_000)
    expect(countdownStatus().textContent).toBe(started)
    await advance(42_000)
    const ended = countdownStatus().textContent
    expect(ended).not.toBe(started)
    await advance(5_000)
    expect(countdownStatus().textContent).toBe(ended)
  })

  test.each([
    ["a 429", () => Response.json({ code: "too_many_attempts" }, { status: 429 }), "Too many attempts, try again later"],
    ["a 500", () => Response.json({ code: "internal_error" }, { status: 500 }), "Something went wrong, try again later"],
    ["a transport failure", () => Promise.reject(new TypeError("network down")), "Something went wrong, try again later"],
    ["an undecodable success", () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } }), "Something went wrong, try again later"],
  ] as const)("shows %s of resend in the banner and stays on /verify", async (_name, respond, message) => {
    stubApi({ [resendPath]: respond })
    await reachFake()
    await advance(60_000)

    fireEvent.click(resendButton())
    await advance(10)

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent(message)
    expect(alert).toHaveClass("error-banner")
    expect(window.location.pathname).toBe("/verify")
    expect(resendButton()).toBeEnabled()
  })

  test("a 401 on resend clears the pending verification and shows /login with no banner", async () => {
    stubApi({ [resendPath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    await reachFake()
    await advance(60_000)

    fireEvent.click(resendButton())
    await advance(10)

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})

describe("CheckEmailPage with a code link from another tab", () => {
  beforeEach(() => {
    localStorage.clear()
    installFakeBroadcastChannel()
  })

  test("replaces the typed code with the link's code, acks, and sends nothing", async () => {
    const fetch = stubApi()
    await reachCheckEmail()
    typeCode("111")

    const replies = sendLink({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))
    await flush()

    expect(replies).toEqual([{ type: "ack" }])
    expect(callsTo(fetch, verifyPath)).toHaveLength(0)
  })

  test("shows the same error for a wrong prefilled code as for a typed one", async () => {
    stubApi({ [verifyPath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachCheckEmail()
    sendLink({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
    await waitFor(() => expect(codeInput()).toHaveValue("482971"))

    fireEvent.click(verifyButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect code")
  })

  test("ignores a link of another flow: no change, no ack", async () => {
    stubApi()
    await reachCheckEmail()
    typeCode("111")

    const replies = [
      sendLink({ kind: "auth", link: { kind: "resetPassword", code: "482971" } }),
      sendLink({ kind: "app", link: { kind: "confirmEmail", code: "482971" } }),
    ]
    await flush()

    expect(codeInput()).toHaveValue("111")
    expect(replies).toEqual([[], []])
  })
})
