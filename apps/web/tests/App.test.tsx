import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../src/App"

const renderApp = (path = "/login") => {
  window.history.replaceState(null, "", path)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
}

describe("App", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test("shows API: ok when the health call succeeds", async () => {
    const fetch = vi.fn(async (_request: Request) => Response.json({ status: "ok" }))
    vi.stubGlobal("fetch", fetch)

    renderApp()

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API: ok"))
    expect(new URL(fetch.mock.calls[0]?.[0].url ?? "").pathname).toBe("/api/health")
  })

  test("shows API unreachable when the fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network down"))))

    renderApp()

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API unreachable"))
  })

  test("shows API: checking while the health call is pending", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})))

    renderApp()

    expect(screen.getByRole("status")).toHaveTextContent("API: checking")
  })

  test("shows API unreachable when the API answers 503 with the database down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ status: "degraded", database: "unreachable" }, { status: 503 })),
    )

    renderApp()

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API unreachable"))
  })

  test("shows API unreachable when the API answers with a non-2xx status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })))

    renderApp()

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API unreachable"))
  })

  test("shows the API status on the Sign up page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "ok" })))

    renderApp("/signup")

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API: ok"))
    expect(screen.getByRole("heading", { name: "Sign up" })).toBeInTheDocument()
  })

  test("shows the brand header on Log in", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})))

    renderApp("/login")

    expect(screen.getByText("Harness")).toBeInTheDocument()
  })

  test("hides the brand header on a page pushed from Log in", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})))

    renderApp("/signup")

    expect(screen.queryByText("Harness")).not.toBeInTheDocument()
  })

  test("shows the API status on the signed-in page", async () => {
    localStorage.setItem("harness.email", "ada@example.com")
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) =>
        new URL(request.url).pathname === "/api/health"
          ? Response.json({ status: "ok" })
          : Response.json({ email: "ada@example.com" }),
      ),
    )

    renderApp("/settings")

    expect((await screen.findByText("API: ok")).closest("[role=status]")).not.toBeNull()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
  })

  test("sends an unknown path to Log in when signed out", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})))

    renderApp("/nowhere")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })
})
