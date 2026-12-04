import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const requestPath = "/api/v1/auth/password-reset"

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

const emailInput = () => screen.getByLabelText("Email")
const sendButton = () => screen.getByRole("button", { name: "Send code" })

// Lets any request the page wrongly sent reach the stub before the test counts calls.
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("ForgotPasswordPage", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test("shows the title, an Email field, a disabled Send code and the back link", () => {
    stubApi()
    renderAt("/password-reset")

    expect(screen.getByRole("heading", { level: 1, name: "Reset your password" })).toBeInTheDocument()
    expect(emailInput()).toHaveValue("")
    expect(sendButton()).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByRole("link", { name: "Back to log in" })).toHaveAttribute("href", "/login")
  })

  test("opens with the email typed on Log in", () => {
    stubApi()
    renderAt("/login")
    fireEvent.change(emailInput(), { target: { value: " ada@example.com " } })

    fireEvent.click(screen.getByRole("link", { name: "Forgot password?" }))

    expect(window.location.pathname).toBe("/password-reset")
    expect(emailInput()).toHaveValue("ada@example.com")
    expect(sendButton()).not.toHaveAttribute("aria-disabled", "true")
  })

  test("shows the field error when the email is left invalid and sends nothing", async () => {
    const fetch = stubApi()
    renderAt("/password-reset")

    fireEvent.change(emailInput(), { target: { value: "ada" } })
    expect(screen.queryByText("Enter a valid email address")).not.toBeInTheDocument()
    fireEvent.blur(emailInput())
    fireEvent.click(sendButton())
    await flush()

    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument()
    expect(emailInput()).toHaveAccessibleDescription("Enter a valid email address")
    expect(callsTo(fetch, requestPath)).toHaveLength(0)
  })

  test("posts the trimmed email and opens Choose a new password with the generic text on a 202", async () => {
    const fetch = stubApi()
    renderAt("/password-reset")

    fireEvent.change(emailInput(), { target: { value: " ada@example.com " } })
    fireEvent.click(sendButton())

    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeInTheDocument()
    expect(await callsTo(fetch, requestPath)[0]?.[0].json()).toEqual({ email: "ada@example.com" })
    expect(window.location.pathname).toBe("/password-reset/confirm")
    expect(screen.getByText("If an account exists for", { exact: false })).toHaveTextContent(
      "If an account exists for ada@example.com, we sent a code",
    )
  })

  test("shows the throttle message in the banner and stays on the page after a 429", async () => {
    stubApi({ [requestPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/password-reset")

    fireEvent.change(emailInput(), { target: { value: "ada@example.com" } })
    fireEvent.click(sendButton())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Too many attempts, try again later")
    expect(alert).toHaveClass("error-banner")
    expect(window.location.pathname).toBe("/password-reset")
  })

  test.each([
    ["a transport failure", () => Promise.reject(new TypeError("network down"))],
    ["a 500", () => Response.json({ code: "internal_error" }, { status: 500 })],
  ] as const)("shows Something went wrong in the banner after %s", async (_name, respond) => {
    stubApi({ [requestPath]: respond })
    renderAt("/password-reset")

    fireEvent.change(emailInput(), { target: { value: "ada@example.com" } })
    fireEvent.click(sendButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(window.location.pathname).toBe("/password-reset")
  })

  test("Back to log in opens Log in", () => {
    stubApi()
    renderAt("/password-reset")

    fireEvent.click(screen.getByRole("link", { name: "Back to log in" }))

    expect(window.location.pathname).toBe("/login")
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument()
  })

  test("Log in shows the Forgot password? link after the Password field", () => {
    stubApi()
    renderAt("/login")

    const link = screen.getByRole("link", { name: "Forgot password?" })
    expect(link).toHaveAttribute("href", "/password-reset")
    expect(screen.getByLabelText("Password").compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(link.closest("p")).toHaveClass("page-footer")
  })
})
