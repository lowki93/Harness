import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const deletePath = "/api/v1/users/me/delete"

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

const password = () => screen.getByLabelText("Current password")
const submitButton = () => screen.getByRole("button", { name: "Delete account" })
const fill = (value = "old password") => fireEvent.change(password(), { target: { value } })
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("DeleteUserPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the permanent warning, the field, a danger submit disabled while empty and a Back link", () => {
    stubApi()
    renderAt("/account/delete")

    expect(screen.getByRole("heading", { level: 1, name: "Delete account" })).toBeInTheDocument()
    expect(screen.getByText(/permanent and cannot be undone/i)).toBeInTheDocument()
    expect(password()).toBeInTheDocument()
    expect(submitButton()).toHaveAttribute("data-variant", "danger")
    expect(submitButton()).toHaveAttribute("aria-disabled", "true")
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/account/security")

    fill()

    expect(submitButton()).toHaveAttribute("aria-disabled", "false")
  })

  test("sends nothing on Enter while the password is empty", async () => {
    const fetch = stubApi()
    renderAt("/account/delete")

    fireEvent.submit(submitButton().closest("form") as HTMLFormElement)
    await flush()

    expect(screen.getByRole("alert")).toHaveTextContent("Enter your password")
    expect(callsTo(fetch, deletePath)).toHaveLength(0)
  })

  test("Back goes to Sign-in & security and sends nothing", async () => {
    const fetch = stubApi()
    renderAt("/account/delete")
    fill()

    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
    expect(callsTo(fetch, deletePath)).toHaveLength(0)
  })

  test("sends the password, then lands on Log in with the deleted notice and the stored email cleared", async () => {
    const fetch = stubApi({ [deletePath]: () => new Response(null, { status: 204 }) })
    renderAt("/account/delete")
    fill("old password")

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your account was deleted.")
    expect(localStorage.getItem("harness.email")).toBeNull()
    const request = callsTo(fetch, deletePath)[0]?.[0]
    expect(request?.method).toBe("POST")
    expect(await request?.clone().json()).toEqual({ currentPassword: "old password" })
  })

  test("shows Incorrect password under the field on a 403 and clears it on edit", async () => {
    stubApi({ [deletePath]: () => Response.json({ code: "incorrect_password" }, { status: 403 }) })
    renderAt("/account/delete")
    fill()

    fireEvent.click(submitButton())

    const error = await screen.findByText("Incorrect password")
    expect(error).toHaveAttribute("role", "alert")
    expect(password()).toHaveAttribute("aria-invalid", "true")
    expect(window.location.pathname).toBe("/account/delete")

    fill("another try")

    expect(screen.queryByText("Incorrect password")).not.toBeInTheDocument()
  })

  test("shows the throttle message in the error banner on a 429", async () => {
    stubApi({ [deletePath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/account/delete")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
    expect(password()).toHaveAttribute("aria-invalid", "false")
  })

  test.each([
    ["a transport error", () => Promise.reject(new TypeError("network down"))],
    ["a 500", async () => Response.json({ code: "internal_error" }, { status: 500 })],
  ])("shows the generic banner on %s and stays signed in", async (_name, handler) => {
    stubApi({ [deletePath]: handler })
    renderAt("/account/delete")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
    expect(window.location.pathname).toBe("/account/delete")
  })

  test("goes to Log in with the expiry message on a 401 session_expired", async () => {
    stubApi({ [deletePath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAt("/account/delete")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
  })

  test("goes to Log in with no notice on a 401 unauthenticated", async () => {
    stubApi({ [deletePath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })
    renderAt("/account/delete")
    fill()

    fireEvent.click(submitButton())

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows the spinner while pending and sends no second request", async () => {
    const fetch = stubApi({ [deletePath]: () => new Promise<Response>(() => {}) })
    renderAt("/account/delete")
    fill()

    fireEvent.click(submitButton())
    await waitFor(() => expect(submitButton()).toHaveAttribute("aria-busy", "true"))
    expect(submitButton().querySelector("[data-spinner]")).not.toBeNull()
    fireEvent.click(submitButton())
    fireEvent.submit(submitButton().closest("form") as HTMLFormElement)
    await flush()

    expect(callsTo(fetch, deletePath)).toHaveLength(1)
  })

  test("sends a signed-out visitor to Log in", () => {
    localStorage.clear()
    stubApi()

    renderAt("/account/delete")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })
})
