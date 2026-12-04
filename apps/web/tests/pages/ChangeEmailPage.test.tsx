import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const emailPath = "/api/v1/users/me/email"

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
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

const newEmail = () => screen.getByLabelText("New email")
const password = () => screen.getByLabelText("Current password")
const submitButton = () => screen.getByRole("button", { name: "Send code" })
const fill = (emailValue = "new@example.com", passwordValue = "old password") => {
  fireEvent.change(newEmail(), { target: { value: emailValue } })
  fireEvent.change(password(), { target: { value: passwordValue } })
}
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("ChangeEmailPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the labelled fields and a Send code submit that is disabled until the form is valid", () => {
    stubApi()
    renderAt("/account/email")

    expect(screen.getByRole("heading", { level: 1, name: "Change email" })).toBeInTheDocument()
    expect(newEmail()).toBeInTheDocument()
    expect(password()).toBeInTheDocument()
    expect(submitButton()).toHaveAttribute("aria-disabled", "true")

    fill()

    expect(submitButton()).toHaveAttribute("aria-disabled", "false")
  })

  test("shows the invalid email error when the field is left and clears it as the user types", () => {
    stubApi()
    renderAt("/account/email")

    fireEvent.change(newEmail(), { target: { value: "nope" } })
    fireEvent.blur(newEmail())
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address")
    expect(newEmail()).toHaveAttribute("aria-invalid", "true")
    expect(newEmail()).toHaveAccessibleDescription("Enter a valid email address")

    fireEvent.change(newEmail(), { target: { value: "new@example.com" } })

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows every error on Enter and sends nothing while the form is invalid", async () => {
    const fetch = stubApi()
    renderAt("/account/email")

    fireEvent.submit(submitButton().closest("form") as HTMLFormElement)
    await flush()

    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(["Enter a valid email address", "Enter your password"])
    expect(callsTo(fetch, emailPath)).toHaveLength(0)
  })

  test("sends the trimmed email and the password, then shows the code page with the new email", async () => {
    const fetch = stubApi({ [emailPath]: () => new Response(null, { status: 204 }) })
    renderAt("/account/email")
    fill("  new@example.com  ")

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument()
    expect(screen.getByText("new@example.com")).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/email/verify")
    const request = callsTo(fetch, emailPath)[0]?.[0]
    expect(await request?.clone().json()).toEqual({ newEmail: "new@example.com", currentPassword: "old password" })
  })

  test("shows This is already your email under New email on a 400 email_unchanged", async () => {
    stubApi({ [emailPath]: () => Response.json({ code: "email_unchanged" }, { status: 400 }) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    const error = await screen.findByText("This is already your email")
    expect(error).toHaveAttribute("role", "alert")
    expect(newEmail()).toHaveAttribute("aria-invalid", "true")
    expect(newEmail()).toHaveAccessibleDescription("This is already your email")
  })

  test("shows the taken message under New email on a 409", async () => {
    stubApi({ [emailPath]: () => Response.json({ code: "email_taken" }, { status: 409 }) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByText("An account already exists with this email")).toHaveAttribute("role", "alert")
    expect(newEmail()).toHaveAccessibleDescription("An account already exists with this email")
  })

  test("shows Incorrect password under Current password on a 403", async () => {
    stubApi({ [emailPath]: () => Response.json({ code: "incorrect_password" }, { status: 403 }) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByText("Incorrect password")).toHaveAttribute("role", "alert")
    expect(password()).toHaveAttribute("aria-invalid", "true")
    expect(password()).toHaveAccessibleDescription("Incorrect password")
  })

  test("shows the throttle message in the error banner on a 429", async () => {
    stubApi({ [emailPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
    expect(newEmail()).toHaveAttribute("aria-invalid", "false")
    expect(password()).toHaveAttribute("aria-invalid", "false")
  })

  test.each([
    ["a transport error", () => Promise.reject(new TypeError("network down"))],
    ["a 500", async () => Response.json({ code: "internal_error" }, { status: 500 })],
    ["an unparsable body", async () => new Response("not json", { status: 500, headers: { "content-type": "application/json" } })],
  ])("shows the generic message in the error banner on %s", async (_name, handler) => {
    stubApi({ [emailPath]: handler })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("goes to Log in with the expiry message on a 401 session_expired", async () => {
    stubApi({ [emailPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
  })

  test("goes to Log in with no notice on a 401 unauthenticated", async () => {
    stubApi({ [emailPath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows the inline spinner while the request is pending", async () => {
    stubApi({ [emailPath]: () => new Promise<Response>(() => {}) })
    renderAt("/account/email")
    fill()

    fireEvent.click(submitButton())

    await waitFor(() => expect(submitButton()).toHaveAttribute("aria-busy", "true"))
    expect(submitButton().querySelector("[data-spinner]")).not.toBeNull()
  })

  test("sends a signed-out visitor to Log in", () => {
    localStorage.clear()
    stubApi()

    renderAt("/account/email")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })
})
