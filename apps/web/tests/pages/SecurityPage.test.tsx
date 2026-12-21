import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

interface Passkey {
  readonly id: string
  readonly name: string
  readonly createdAt: string
  readonly lastUsedAt: string | null
}

const passkeysPath = "/api/v1/passkeys"
const passkeyPath = (id: string) => `${passkeysPath}/${id}`

// Local noon keeps every date on the same calendar day whatever the time zone of the machine.
const localDay = (month: number, day: number) => new Date(2026, month - 1, day, 12).toISOString()

const laptop: Passkey = { id: "11111111-1111-4111-8111-111111111111", name: "Chrome on macOS", createdAt: localDay(12, 6), lastUsedAt: localDay(12, 9) }
const phone: Passkey = { id: "22222222-2222-4222-8222-222222222222", name: "Safari on iOS", createdAt: localDay(12, 7), lastUsedAt: null }

const manyPasskeys = (count: number): Passkey[] =>
  Array.from({ length: count }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, name: `Passkey ${index + 1}`, createdAt: localDay(12, 1), lastUsedAt: null }))

// A stateful API: the list reflects what the remove route took away; the password is "hunter22".
const stubApi = (initial: readonly Passkey[] = [], overrides: Record<string, (request: Request) => Response | Promise<Response>> = {}) => {
  let passkeys = [...initial]
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const override = overrides[`${request.method} ${pathname}`]
    if (override) return override(request)
    if (pathname === "/api/v1/users/me") return new Promise<Response>(() => {})
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    if (pathname === passkeysPath && request.method === "GET") return Response.json({ passkeys, limit: 10 })
    const removed = passkeys.find((passkey) => passkeyPath(passkey.id) === pathname)
    if (removed && request.method === "DELETE") {
      const { currentPassword } = (await request.clone().json()) as { currentPassword: string }
      if (currentPassword === "throttled") return Response.json({ code: "too_many_attempts" }, { status: 429 })
      if (currentPassword !== "hunter22") return Response.json({ code: "incorrect_password" }, { status: 403 })
      passkeys = passkeys.filter((passkey) => passkey !== removed)
      return new Response(null, { status: 204 })
    }
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const callsTo = (fetch: ReturnType<typeof stubApi>, method: string, path: string) =>
  fetch.mock.calls.filter(([request]) => request.method === method && new URL(request.url).pathname === path)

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
    expect(document.querySelector(".app-card .brand-header")).toBeNull()
  })

  test("Back returns to the signed-in page", async () => {
    renderAt("/account/security")

    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/settings")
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

  test("offers Devices as a secondary button that opens /account/devices", async () => {
    renderAt("/account/security")

    const button = screen.getByRole("button", { name: "Devices" })
    expect(button).toHaveAttribute("data-variant", "secondary")
    fireEvent.click(button)

    expect(await screen.findByRole("heading", { level: 1, name: "Devices" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/devices")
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

  test("offers a danger button Delete account after Change password, Devices and Passkeys that opens /account/delete and its Back returns here", async () => {
    renderAt("/account/security")

    const buttons = screen.getAllByRole("button").map((button) => button.textContent)
    expect(buttons).toEqual(["Change email", "Change password", "Devices", "Passkeys", "Delete account"])
    const button = screen.getByRole("button", { name: "Delete account" })
    expect(button).toHaveAttribute("data-variant", "danger")

    fireEvent.click(button)
    expect(await screen.findByRole("heading", { level: 1, name: "Delete account" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/delete")
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("offers Passkeys as a secondary button that opens /account/security/passkeys and its Back returns here", async () => {
    renderAt("/account/security")

    const button = screen.getByRole("button", { name: "Passkeys" })
    expect(button).toHaveAttribute("data-variant", "secondary")
    fireEvent.click(button)

    expect(await screen.findByRole("heading", { level: 1, name: "Passkeys" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security/passkeys")
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("shows no passkey list, status or Add button and does not fetch passkeys", () => {
    const fetch = stubApi([laptop])
    renderAt("/account/security")

    expect(screen.queryByRole("button", { name: "Add a passkey" })).not.toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Passkeys" })).not.toBeInTheDocument()
    expect(screen.queryByText(/Two-factor authentication/)).not.toBeInTheDocument()
    expect(callsTo(fetch, "GET", passkeysPath)).toHaveLength(0)
  })
})
