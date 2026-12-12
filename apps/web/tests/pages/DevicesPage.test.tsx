import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const sessionsPath = "/api/v1/users/me/sessions"
const logOutOthersPath = "/api/v1/users/me/sessions/log-out-others"
const logOutPath = (id: string) => `/api/v1/users/me/sessions/${id}/log-out`

interface Device {
  readonly id: string
  readonly label: string | null
  readonly signedInAt: string
  readonly lastActiveAt: string
  readonly current: boolean
}

// Local noon keeps every date on the same calendar day whatever the time zone of the machine.
const localDay = (month: number, day: number) => new Date(2026, month - 1, day, 12).toISOString()

const thisDevice: Device = {
  id: "11111111-1111-4111-8111-111111111111",
  label: "Firefox on Windows",
  signedInAt: localDay(12, 6),
  lastActiveAt: localDay(12, 6),
  current: true,
}
const phone: Device = {
  id: "22222222-2222-4222-8222-222222222222",
  label: "Harness app on iPhone",
  signedInAt: localDay(11, 28),
  lastActiveAt: localDay(12, 5),
  current: false,
}
const oldLaptop: Device = {
  id: "33333333-3333-4333-8333-333333333333",
  label: null,
  signedInAt: localDay(9, 14),
  lastActiveAt: localDay(11, 9),
  current: false,
}

// A stateful API: the list reflects what the log-out routes removed.
const stubApi = (initial: readonly Device[], overrides: Record<string, Handler> = {}) => {
  let devices = [...initial]
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const override = overrides[pathname]
    if (override) return override(request)
    if (pathname === sessionsPath) return Response.json({ sessions: devices })
    if (pathname === logOutOthersPath) {
      devices = devices.filter((device) => device.current)
      return new Response(null, { status: 204 })
    }
    const removed = devices.find((device) => logOutPath(device.id) === pathname)
    if (removed) {
      devices = devices.filter((device) => device !== removed)
      return new Response(null, { status: 204 })
    }
    if (pathname === mePath) return Response.json({ email: "ada@example.com" })
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const callsTo = (fetch: ReturnType<typeof stubApi>, path: string, method?: string) =>
  fetch.mock.calls.filter(
    ([request]) => new URL(request.url).pathname === path && (method === undefined || request.method === method),
  )

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

const logOutButton = (label: string) => {
  const row = screen.getByText(label).closest("li")
  if (!row) throw new Error(`No row for ${label}`)
  return within(row).getByRole("button", { name: "Log out" })
}

const rows = async () => within(await screen.findByRole("list", { name: "Devices" })).getAllByRole("listitem")

describe("DevicesPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(2026, 11, 6, 15))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("sends a signed-out visitor to Log in", async () => {
    localStorage.clear()
    stubApi([thisDevice])

    renderAt("/account/devices")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })

  test("shows a Devices title and a Back link to Sign-in & security", async () => {
    stubApi([thisDevice])
    renderAt("/account/devices")

    expect(screen.getByRole("heading", { level: 1, name: "Devices" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("button", { name: "Change email" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("lists this device first with a This device marker, no button and Active today", async () => {
    stubApi([thisDevice, phone])
    renderAt("/account/devices")

    const [first] = await rows()

    expect(first).toHaveTextContent("Firefox on Windows")
    expect(first).toHaveTextContent("This device")
    expect(first).toHaveTextContent("Signed in Dec 6, 2026")
    expect(first).toHaveTextContent("Active today")
    expect(within(first as HTMLElement).queryByRole("button")).not.toBeInTheDocument()
  })

  test("lists the other devices with their dates and a Log out button each", async () => {
    stubApi([thisDevice, phone, oldLaptop])
    renderAt("/account/devices")

    const [, second, third] = await rows()

    expect(second).toHaveTextContent("Harness app on iPhone")
    expect(second).toHaveTextContent("Signed in Nov 28, 2026")
    expect(second).toHaveTextContent("Last active Dec 5, 2026")
    expect(within(second as HTMLElement).getByRole("button", { name: "Log out" })).toHaveAttribute("data-variant", "danger-link")
    expect(third).toHaveTextContent("Last active Nov 9, 2026")
    expect(within(third as HTMLElement).getByRole("button", { name: "Log out" })).toHaveAttribute("data-variant", "danger-link")
  })

  test("shows Unknown device for a session without a label", async () => {
    stubApi([thisDevice, oldLaptop])
    renderAt("/account/devices")

    const [, second] = await rows()

    expect(second).toHaveTextContent("Unknown device")
  })

  test("describes each row's Log out button with its device name for screen readers", async () => {
    stubApi([thisDevice, phone])
    renderAt("/account/devices")

    await rows()

    expect(logOutButton("Harness app on iPhone")).toHaveAccessibleDescription("Harness app on iPhone")
  })

  test("logs out one device with no dialog and drops its row after the refetch", async () => {
    const fetch = stubApi([thisDevice, phone, oldLaptop])
    renderAt("/account/devices")
    await rows()

    fireEvent.click(logOutButton("Harness app on iPhone"))

    await waitFor(async () => expect(await rows()).toHaveLength(2))
    expect(screen.queryByText("Harness app on iPhone")).not.toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(callsTo(fetch, logOutPath(phone.id), "POST")).toHaveLength(1)
  })

  test("announces the one-device log out and moves focus to the status", async () => {
    stubApi([thisDevice, phone, oldLaptop])
    renderAt("/account/devices")
    await rows()

    logOutButton("Harness app on iPhone").focus()
    fireEvent.click(logOutButton("Harness app on iPhone"))

    const status = await screen.findByText("Logged out Harness app on iPhone.")
    expect(status).toHaveAttribute("role", "status")
    await waitFor(() => expect(status).toHaveFocus())
  })

  test("just refreshes when the session was already gone (204)", async () => {
    const fetch = stubApi([thisDevice, phone], {
      [logOutPath(phone.id)]: () => new Response(null, { status: 204 }),
    })
    renderAt("/account/devices")
    await rows()
    const listCalls = callsTo(fetch, sessionsPath, "GET").length

    fireEvent.click(logOutButton("Harness app on iPhone"))

    await waitFor(() => expect(callsTo(fetch, sessionsPath, "GET").length).toBe(listCalls + 1))
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("hides Log out of all other devices when only this device exists", async () => {
    stubApi([thisDevice])
    renderAt("/account/devices")

    await rows()

    expect(screen.queryByRole("button", { name: "Log out of all other devices" })).not.toBeInTheDocument()
  })

  test("shows Log out of all other devices as a danger button when another device exists", async () => {
    stubApi([thisDevice, phone])
    renderAt("/account/devices")

    await rows()

    expect(screen.getByRole("button", { name: "Log out of all other devices" })).toHaveAttribute("data-variant", "danger")
  })

  test("opens a confirmation dialog with the copy, moving focus in", async () => {
    stubApi([thisDevice, phone])
    renderAt("/account/devices")
    await rows()

    fireEvent.click(screen.getByRole("button", { name: "Log out of all other devices" }))

    const dialog = await screen.findByRole("dialog", { name: "Log out of all other devices?" })
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(dialog).toHaveTextContent("You'll stay logged in on this device. The others will need to log in again.")
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  test("Cancel closes the dialog without a request and returns focus to the trigger", async () => {
    const fetch = stubApi([thisDevice, phone])
    renderAt("/account/devices")
    await rows()
    const trigger = screen.getByRole("button", { name: "Log out of all other devices" })
    trigger.focus()
    fireEvent.click(trigger)

    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(callsTo(fetch, logOutOthersPath)).toHaveLength(0)
    expect(trigger).toHaveFocus()
  })

  test("Escape cancels the dialog without a request", async () => {
    const fetch = stubApi([thisDevice, phone])
    renderAt("/account/devices")
    await rows()
    fireEvent.click(screen.getByRole("button", { name: "Log out of all other devices" }))
    const dialog = await screen.findByRole("dialog")

    fireEvent.keyDown(dialog, { key: "Escape" })

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(callsTo(fetch, logOutOthersPath)).toHaveLength(0)
  })

  test("confirming logs out the others, lists only this device and announces the result", async () => {
    const fetch = stubApi([thisDevice, phone, oldLaptop])
    renderAt("/account/devices")
    await rows()
    fireEvent.click(screen.getByRole("button", { name: "Log out of all other devices" }))

    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Log out" }))

    const status = await screen.findByText("Logged out of all other devices.")
    expect(status).toHaveAttribute("role", "status")
    await waitFor(() => expect(status).toHaveFocus())
    await waitFor(async () => expect(await rows()).toHaveLength(1))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Log out of all other devices" })).not.toBeInTheDocument()
    expect(callsTo(fetch, logOutOthersPath, "POST")).toHaveLength(1)
  })

  test("shows the usual error banner and keeps the list when logging out one device fails", async () => {
    stubApi([thisDevice, phone], { [logOutPath(phone.id)]: () => Response.json({ code: "internal_error" }, { status: 500 }) })
    renderAt("/account/devices")
    await rows()

    fireEvent.click(logOutButton("Harness app on iPhone"))

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(await rows()).toHaveLength(2)
  })

  test("shows the banner and keeps the list when logging out all others fails", async () => {
    stubApi([thisDevice, phone], { [logOutOthersPath]: () => Promise.reject(new TypeError("network down")) })
    renderAt("/account/devices")
    await rows()
    fireEvent.click(screen.getByRole("button", { name: "Log out of all other devices" }))

    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Log out" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(await rows()).toHaveLength(2)
    expect(screen.queryByText("Logged out of all other devices.")).not.toBeInTheDocument()
  })

  test("shows the banner when the list cannot be loaded", async () => {
    stubApi([], { [sessionsPath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })
    renderAt("/account/devices")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("goes to Log in with the expiry message on a 401 session_expired", async () => {
    stubApi([], { [sessionsPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAt("/account/devices")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
  })

  test("goes to Log in on a 401 while logging out one device", async () => {
    stubApi([thisDevice, phone], { [logOutPath(phone.id)]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAt("/account/devices")
    await rows()

    fireEvent.click(logOutButton("Harness app on iPhone"))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })
})
