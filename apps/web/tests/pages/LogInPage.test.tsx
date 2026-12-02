import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
}

const fillAndSubmit = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } })
  fireEvent.click(screen.getByRole("button", { name: "Log in" }))
}

const logInPath = "/api/v1/auth/log-in"

describe("LogInPage", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test("goes back to Log in after following the Sign up link", async () => {
    stubApi()
    window.history.pushState(null, "", "/signup")
    window.history.pushState(null, "", "/login")
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <App />
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole("link", { name: "Sign up" }))
    expect(await screen.findByRole("heading", { name: "Sign up" })).toBeInTheDocument()
    window.history.back()

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("shows the Log in form with a link to Sign up", () => {
    stubApi()

    renderAt("/login")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup")
  })

  test("opens Sign up from the link and comes back to Log in", () => {
    stubApi()
    renderAt("/login")

    fireEvent.click(screen.getByRole("link", { name: "Sign up" }))
    expect(screen.getByRole("heading", { name: "Sign up" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/signup")

    fireEvent.click(screen.getByRole("link", { name: "Log in" }))
    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("logs in and lands on the signed-in page with the account email", async () => {
    const fetch = stubApi({ [logInPath]: () => Response.json({ token: "secret", email: "ada@example.com" }) })
    renderAt("/login")

    fillAndSubmit("Ada@Example.com", "correct horse")

    expect(await screen.findByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/")
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
    const request = fetch.mock.calls.map(([call]) => call).find((call) => new URL(call.url).pathname === logInPath)
    expect(await request?.json()).toEqual({ email: "Ada@Example.com", password: "correct horse" })
  })

  test("shows Incorrect email or password on a 401 and keeps the input", async () => {
    stubApi({ [logInPath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "wrong password")

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password")
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com")
    expect(screen.getByLabelText("Password")).toHaveValue("wrong password")
    expect(window.location.pathname).toBe("/login")
  })

  test("shows Enter your email and password locally and sends no request when a field is empty", async () => {
    const fetch = stubApi()
    renderAt("/login")

    fillAndSubmit("", "")
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your email and password")
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
    fireEvent.click(screen.getByRole("button", { name: "Log in" }))
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your email and password")
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

    expect(fetch.mock.calls.filter(([call]) => new URL(call.url).pathname === logInPath)).toHaveLength(0)
  })

  test("shows Enter your email and password when the server answers invalid_input, without the sign-up rule", async () => {
    stubApi({ [logInPath]: () => Response.json({ code: "invalid_input" }, { status: 400 }) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "x")

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Enter your email and password")
    expect(alert).not.toHaveTextContent("128")
  })

  test("shows Too many attempts on a 429", async () => {
    stubApi({ [logInPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
  })

  test("shows Something went wrong on a server error and keeps the input", async () => {
    stubApi({ [logInPath]: () => new Response("boom", { status: 500 }) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com")
  })

  test("shows Something went wrong when the server answers internal_error", async () => {
    stubApi({ [logInPath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("shows Something went wrong when the network fails", async () => {
    stubApi({ [logInPath]: () => Promise.reject(new TypeError("network down")) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("keeps the Log in label, busy and disabled while sending", async () => {
    stubApi({ [logInPath]: () => new Promise<Response>(() => {}) })
    renderAt("/login")

    fillAndSubmit("ada@example.com", "correct horse")

    const button = await screen.findByRole("button", { name: "Log in" })
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"))
    expect(button).toHaveAttribute("aria-busy", "true")
  })

  test("shows the footer prompt and a brand header with a Log in heading", () => {
    stubApi()
    renderAt("/login")

    expect(screen.getByText("No account yet?")).toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument()
    expect(screen.getByText("Harness")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Harness" })).not.toBeInTheDocument()
  })

  test("labels the fields for autofill and submits through a form", () => {
    stubApi()
    renderAt("/login")

    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email")
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password")
    expect(screen.getByRole("button", { name: "Log in" })).toHaveAttribute("type", "submit")
  })

  test("masks the password and reveals it with the toggle", () => {
    stubApi()
    renderAt("/login")
    const password = screen.getByLabelText("Password")
    expect(password).toHaveAttribute("type", "password")

    fireEvent.click(screen.getByRole("button", { name: "Show password" }))
    expect(password).toHaveAttribute("type", "text")

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }))
    expect(password).toHaveAttribute("type", "password")
  })
})
