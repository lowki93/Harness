import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

const stubApi = () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const pathname = new URL(request.url).pathname
      if (pathname === "/api/v1/users/me") return new Promise<Response>(() => {})
      if (pathname === "/api/health") return Response.json({ status: "ok" })
      return new Response("not stubbed", { status: 500 })
    }),
  )
}

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

describe("SecurityPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    stubApi()
  })

  test("sends a signed-out visitor to Log in", () => {
    localStorage.clear()

    renderAt("/account/security")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("shows the Sign-in & security title and no brand header", () => {
    renderAt("/account/security")

    expect(screen.getByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(document.querySelector(".brand-header")).toBeNull()
  })

  test("Back returns to the signed-in page", async () => {
    renderAt("/account/security")

    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/")
  })

  test("offers Change email and Change password as secondary buttons", () => {
    renderAt("/account/security")

    expect(screen.getByRole("button", { name: "Change email" })).toHaveAttribute("data-variant", "secondary")
    expect(screen.getByRole("button", { name: "Change password" })).toHaveAttribute("data-variant", "secondary")
  })

  test("Change email opens /account/email and its Back returns here", async () => {
    renderAt("/account/security")

    fireEvent.click(screen.getByRole("button", { name: "Change email" }))
    expect(await screen.findByRole("heading", { level: 1, name: "Change email" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/email")
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("Change password opens /account/password and its Back returns here", async () => {
    renderAt("/account/security")

    fireEvent.click(screen.getByRole("button", { name: "Change password" }))
    expect(await screen.findByRole("heading", { level: 1, name: "Change password" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/password")
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("offers a danger link Delete account after Change password that opens /account/delete and its Back returns here", async () => {
    renderAt("/account/security")

    const buttons = screen.getAllByRole("button").map((button) => button.textContent)
    expect(buttons).toEqual(["Change email", "Change password", "Delete account"])
    const button = screen.getByRole("button", { name: "Delete account" })
    expect(button).toHaveAttribute("data-variant", "danger-link")

    fireEvent.click(button)
    expect(await screen.findByRole("heading", { level: 1, name: "Delete account" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/delete")
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })
})
