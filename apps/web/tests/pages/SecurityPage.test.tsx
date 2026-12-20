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

const passkeysPath = "/api/v1/users/me/passkeys"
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

  test("offers a danger button Delete account after Change password and Devices that opens /account/delete and its Back returns here", async () => {
    renderAt("/account/security")

    await screen.findByRole("button", { name: "Add a passkey" })
    const buttons = screen.getAllByRole("button").map((button) => button.textContent)
    expect(buttons).toEqual(["Change email", "Change password", "Devices", "Add a passkey", "Delete account"])
    const button = screen.getByRole("button", { name: "Delete account" })
    expect(button).toHaveAttribute("data-variant", "danger")

    fireEvent.click(button)
    expect(await screen.findByRole("heading", { level: 1, name: "Delete account" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/delete")
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })
})

describe("SecurityPage passkeys", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  const openRemove = async (name: string) => {
    fireEvent.click(await screen.findByRole("button", { name: `Remove ${name}` }))
    return screen.findByRole("dialog")
  }

  const confirmRemoval = (dialog: HTMLElement, password: string) => {
    fireEvent.change(within(dialog).getByLabelText("Current password"), { target: { value: password } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }))
  }

  test("shows a labelled placeholder while the passkeys load", () => {
    stubApi([laptop], { [`GET ${passkeysPath}`]: () => new Promise<Response>(() => {}) })

    renderAt("/account/security")

    expect(screen.getByText("Loading passkeys")).toHaveAttribute("role", "status")
    expect(screen.queryByRole("button", { name: "Add a passkey" })).not.toBeInTheDocument()
  })

  test("lists each passkey with its name, date added and last use, and says two-factor is on", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const list = await screen.findByRole("list", { name: "Passkeys" })
    const rows = within(list).getAllByRole("listitem")
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent("Chrome on macOS")
    expect(rows[0]).toHaveTextContent("Added Dec 6, 2026 · Last used Dec 9, 2026")
    expect(rows[1]).toHaveTextContent("Safari on iOS")
    expect(rows[1]).toHaveTextContent("Added Dec 7, 2026 · Never used")
    expect(screen.getByText("Two-factor authentication is on.")).toBeInTheDocument()
  })

  test("says two-factor is off and invites the first passkey when there is none", async () => {
    stubApi([])
    renderAt("/account/security")

    expect(await screen.findByText("Two-factor authentication is off. Add a passkey to turn it on.")).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Passkeys" })).not.toBeInTheDocument()
  })

  test("Add a passkey opens /account/passkeys/new", async () => {
    stubApi([laptop])
    renderAt("/account/security")

    fireEvent.click(await screen.findByRole("button", { name: "Add a passkey" }))

    await waitFor(() => expect(window.location.pathname).toBe("/account/passkeys/new"))
  })

  test("disables Add with a message at the limit of 10 passkeys", async () => {
    stubApi(manyPasskeys(10))
    renderAt("/account/security")

    const add = await screen.findByRole("button", { name: "Add a passkey" })
    expect(add).toBeDisabled()
    expect(add).toHaveAccessibleDescription("You have reached the limit of 10 passkeys. Remove one to add another.")
  })

  test("keeps Add enabled at 9 passkeys", async () => {
    stubApi(manyPasskeys(9))
    renderAt("/account/security")

    expect(await screen.findByRole("button", { name: "Add a passkey" })).toBeEnabled()
  })

  test("Remove opens a dialog asking for the current password and moves focus into it", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")

    expect(dialog).toHaveAccessibleName("Remove Chrome on macOS?")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(within(dialog).getByLabelText("Current password")).toBeInTheDocument()
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  test("removes the passkey after the current password and announces it", async () => {
    const fetch = stubApi([laptop, phone])
    renderAt("/account/security")

    confirmRemoval(await openRemove("Chrome on macOS"), "hunter22")

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    await waitFor(() => expect(screen.queryByText("Chrome on macOS")).not.toBeInTheDocument())
    expect(screen.getByText("Safari on iOS")).toBeInTheDocument()
    expect(screen.getByText("Two-factor authentication is on.")).toBeInTheDocument()
    expect(screen.getByText("Passkey removed.")).toHaveAttribute("role", "status")
    expect(await callsTo(fetch, "DELETE", passkeyPath(laptop.id))[0]?.[0].clone().json()).toEqual({ currentPassword: "hunter22" })
  })

  test("a wrong current password shows the error in the dialog and removes nothing", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    confirmRemoval(dialog, "nope")

    expect(await within(dialog).findByText("Incorrect password")).toBeInTheDocument()
    expect(within(dialog).getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Chrome on macOS")).toBeInTheDocument()
  })

  test("the throttle shows its message in an alert inside the dialog", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    confirmRemoval(dialog, "throttled")

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
  })

  test("asks for the password before sending anything", async () => {
    const fetch = stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }))

    expect(await within(dialog).findByText("Enter your password")).toBeInTheDocument()
    expect(callsTo(fetch, "DELETE", passkeyPath(laptop.id))).toHaveLength(0)
  })

  test("submits with Enter in the password field", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    const field = within(dialog).getByLabelText("Current password")
    fireEvent.change(field, { target: { value: "hunter22" } })
    fireEvent.submit(field)

    await waitFor(() => expect(screen.queryByText("Chrome on macOS")).not.toBeInTheDocument())
  })

  test("Cancel closes the dialog without a request and returns focus to Remove", async () => {
    const fetch = stubApi([laptop, phone])
    renderAt("/account/security")

    const trigger = await screen.findByRole("button", { name: "Remove Chrome on macOS" })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(callsTo(fetch, "DELETE", passkeyPath(laptop.id))).toHaveLength(0)
  })

  test("Escape closes the dialog", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    fireEvent.keyDown(dialog, { key: "Escape" })

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  test("Tab stays inside the dialog, from the last control back to the first and the other way", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    const cancel = within(dialog).getByRole("button", { name: "Cancel" })
    const confirm = within(dialog).getByRole("button", { name: "Remove" })
    const field = within(dialog).getByLabelText("Current password")

    confirm.focus()
    fireEvent.keyDown(confirm, { key: "Tab" })
    expect(field).toHaveFocus()
    fireEvent.keyDown(field, { key: "Tab", shiftKey: true })
    expect(confirm).toHaveFocus()
    expect(cancel).toBeInTheDocument()
  })

  test("removing the last passkey warns first that two-factor will turn off, then shows it off", async () => {
    stubApi([laptop])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")
    expect(dialog).toHaveTextContent("two-factor authentication will be turned off")
    confirmRemoval(dialog, "hunter22")

    expect(await screen.findByText("Two-factor authentication is off. Add a passkey to turn it on.")).toBeInTheDocument()
    expect(screen.getByText("Passkey removed. Two-factor authentication is off.")).toHaveAttribute("role", "status")
  })

  test("a passkey that is not the last one carries no turn-off warning", async () => {
    stubApi([laptop, phone])
    renderAt("/account/security")

    const dialog = await openRemove("Chrome on macOS")

    expect(dialog).not.toHaveTextContent("turned off")
  })

  test("announces the passkey just added, handed over by the add page", async () => {
    stubApi([laptop])
    window.history.replaceState({ passkeyAdded: "Chrome on macOS" }, "", "/account/security")
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <App />
      </QueryClientProvider>,
    )

    await screen.findByRole("list", { name: "Passkeys" })

    expect(screen.getByText("Passkey “Chrome on macOS” added.")).toHaveAttribute("role", "status")
  })

  test("shows an alert when the list fails to load", async () => {
    stubApi([], { [`GET ${passkeysPath}`]: () => Response.json({ code: "internal_error" }, { status: 500 }) })
    renderAt("/account/security")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("a 401 on the list sends the visitor to Log in", async () => {
    stubApi([], { [`GET ${passkeysPath}`]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAt("/account/security")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })
})
