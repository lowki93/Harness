import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const passwordPath = "/api/v1/users/me/password"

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

const current = () => screen.getByLabelText("Current password")
const next = () => screen.getByLabelText("New password")
const confirmation = () => screen.getByLabelText("Confirm new password")
const submitButton = () => screen.getByRole("button", { name: "Change password" })
const fill = (currentValue = "old password", nextValue = "new password", confirmationValue = nextValue) => {
  fireEvent.change(current(), { target: { value: currentValue } })
  fireEvent.change(next(), { target: { value: nextValue } })
  fireEvent.change(confirmation(), { target: { value: confirmationValue } })
}
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("ChangePasswordPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the labelled fields and a Change password submit that is disabled until the form is valid", () => {
    stubApi()
    renderAt("/account/password")

    expect(screen.getByRole("heading", { level: 1, name: "Change password" })).toBeInTheDocument()
    expect(current()).toBeInTheDocument()
    expect(next()).toBeInTheDocument()
    expect(confirmation()).toBeInTheDocument()
    expect(submitButton()).toHaveAttribute("aria-disabled", "true")

    fill()

    expect(submitButton()).toHaveAttribute("aria-disabled", "false")
  })

  test("shows the length error when the new password is left too short and clears it as the user types", () => {
    stubApi()
    renderAt("/account/password")

    fireEvent.change(next(), { target: { value: "short" } })
    fireEvent.blur(next())
    expect(screen.getByRole("alert")).toHaveTextContent("Password must be 8 to 128 characters")
    expect(next()).toHaveAttribute("aria-invalid", "true")
    expect(next()).toHaveAccessibleDescription(/Password must be 8 to 128 characters/)

    fireEvent.change(next(), { target: { value: "long enough now" } })

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows Passwords do not match when the confirmation is left different", () => {
    stubApi()
    renderAt("/account/password")

    fireEvent.change(next(), { target: { value: "new password" } })
    fireEvent.change(confirmation(), { target: { value: "other password" } })
    fireEvent.blur(confirmation())

    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match")
  })

  test("shows every error on Enter and sends nothing while the form is invalid", async () => {
    const fetch = stubApi()
    renderAt("/account/password")

    fireEvent.submit(submitButton().closest("form") as HTMLFormElement)
    await flush()

    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Enter your password",
      "Password must be 8 to 128 characters",
    ])
    expect(callsTo(fetch, passwordPath)).toHaveLength(0)
  })

  test("sends the passwords, then shows the signed-in page with Password changed announced", async () => {
    const fetch = stubApi({ [passwordPath]: () => new Response(null, { status: 204 }) })
    renderAt("/account/password")
    fill("old password", "new password")

    fireEvent.click(submitButton())

    expect(await screen.findByText("Password changed")).toHaveAttribute("role", "status")
    expect(window.location.pathname).toBe("/settings")
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    const request = callsTo(fetch, passwordPath)[0]?.[0]
    expect(await request?.clone().json()).toEqual({ currentPassword: "old password", newPassword: "new password" })
  })

  test("shows Incorrect password under Current password on a 403", async () => {
    stubApi({ [passwordPath]: () => Response.json({ code: "incorrect_password" }, { status: 403 }) })
    renderAt("/account/password")
    fill()

    fireEvent.click(submitButton())

    const error = await screen.findByText("Incorrect password")
    expect(error).toHaveAttribute("role", "alert")
    expect(current()).toHaveAttribute("aria-invalid", "true")
    expect(current()).toHaveAccessibleDescription("Incorrect password")
    expect(window.location.pathname).toBe("/account/password")
  })

  test("clears the Incorrect password error when the user edits the current password", async () => {
    stubApi({ [passwordPath]: () => Response.json({ code: "incorrect_password" }, { status: 403 }) })
    renderAt("/account/password")
    fill()
    fireEvent.click(submitButton())
    await screen.findByText("Incorrect password")

    fireEvent.change(current(), { target: { value: "another try" } })

    expect(screen.queryByText("Incorrect password")).not.toBeInTheDocument()
  })

  test("shows the throttle message in the error banner on a 429", async () => {
    stubApi({ [passwordPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/account/password")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
    expect(current()).toHaveAttribute("aria-invalid", "false")
  })

  test.each([
    ["a transport error", () => Promise.reject(new TypeError("network down"))],
    ["a 500", async () => Response.json({ code: "internal_error" }, { status: 500 })],
    ["an unparsable body", async () => new Response("not json", { status: 500, headers: { "content-type": "application/json" } })],
  ])("shows the generic message in the error banner on %s", async (_name, handler) => {
    stubApi({ [passwordPath]: handler })
    renderAt("/account/password")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("goes to Log in with the expiry message on a 401 session_expired", async () => {
    stubApi({ [passwordPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAt("/account/password")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
  })

  test("goes to Log in with no notice on a 401 unauthenticated", async () => {
    stubApi({ [passwordPath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    renderAt("/account/password")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows the inline spinner while the request is pending", async () => {
    stubApi({ [passwordPath]: () => new Promise<Response>(() => {}) })
    renderAt("/account/password")
    fill()

    fireEvent.click(submitButton())

    await waitFor(() => expect(submitButton()).toHaveAttribute("aria-busy", "true"))
    expect(submitButton().querySelector("[data-spinner]")).not.toBeNull()
  })

  test("sends a signed-out visitor to Log in", () => {
    localStorage.clear()
    stubApi()

    renderAt("/account/password")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })
})
