import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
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

const mePath = "/api/v1/users/me"
const logOutPath = "/api/v1/auth/log-out"

describe("SignedInPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the stored email and Log out at once, before the session check answers", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
  })

  test("stays signed in when the session check succeeds", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json({ email: "ada@example.com" }) })

    renderAt("/")

    await waitFor(() => expect(fetch.mock.calls.some(([request]) => new URL(request.url).pathname === mePath)).toBe(true))
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
  })

  test("goes to Log in without a message when the session is not authenticated", async () => {
    stubApi({ [mePath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })

    renderAt("/")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
    expect(window.location.pathname).toBe("/login")
  })

  test("goes to Log in with the expiry message when the session expired", async () => {
    stubApi({ [mePath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })

    renderAt("/")

    expect(await screen.findByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
  })

  test("stays signed in when the session check cannot reach the network", async () => {
    const fetch = stubApi({ [mePath]: () => Promise.reject(new TypeError("network down")) })

    renderAt("/")

    await waitFor(() => expect(fetch.mock.calls.some(([request]) => new URL(request.url).pathname === mePath)).toBe(true))
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("logs out, clears the stored email and shows Log in", async () => {
    const fetch = stubApi({
      [mePath]: () => Response.json({ email: "ada@example.com" }),
      [logOutPath]: () => new Response(null, { status: 204 }),
    })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
    expect(fetch.mock.calls.some(([request]) => new URL(request.url).pathname === logOutPath)).toBe(true)
  })

  test("still shows Log in and clears the stored email when the log-out request fails", async () => {
    stubApi({
      [mePath]: () => Response.json({ email: "ada@example.com" }),
      [logOutPath]: () => Promise.reject(new TypeError("network down")),
    })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
  })

  test("sends a signed-in user from /login to the signed-in page", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/login")

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/")
  })

  test("sends a signed-in user from /signup to the signed-in page", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/signup")
    expect(window.location.pathname).toBe("/")
  })

  test("sends a signed-out visitor of the signed-in page to Log in", () => {
    localStorage.clear()
    stubApi()

    renderAt("/")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })
})
