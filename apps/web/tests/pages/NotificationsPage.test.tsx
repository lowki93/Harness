import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { FakeEventSource, installFakeEventSource } from "../support/fake-event-source"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const listPath = "/api/v1/users/me/notifications"
const readPath = "/api/v1/users/me/notifications/read"

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === mePath) return Response.json({ email: "ada@example.com", username: null, fullName: "Ada Lovelace", avatarUrl: null })
    if (pathname === readPath) return new Response(null, { status: 204 })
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
  return queryClient
}

const callsTo = (fetch: ReturnType<typeof stubApi>, path: string, method?: string) =>
  fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === path && (method === undefined || request.method === method))

const signIn = {
  id: "11111111-1111-4111-8111-111111111111",
  type: "new_sign_in",
  deviceLabel: "Pixel 8",
  actorDeviceLabel: null,
  createdAt: "2020-12-09T12:00:00.000Z",
  read: false,
}
const loggedOut = {
  id: "22222222-2222-4222-8222-222222222222",
  type: "device_logged_out",
  deviceLabel: "iPhone",
  actorDeviceLabel: "Safari on macOS",
  createdAt: "2020-12-08T12:00:00.000Z",
  read: true,
}

const listOf = (items: readonly object[], unreadCount: number) => () => Response.json({ items, unreadCount })

const hideTabThenShowIt = () => {
  const state = vi.spyOn(document, "visibilityState", "get")
  state.mockReturnValue("hidden")
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
  state.mockReturnValue("visible")
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
}

describe("NotificationsPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test("shows a busy block of three hidden placeholder rows while loading, with no visible hint", async () => {
    stubApi({ [listPath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    const status = await screen.findByText("Loading notifications")
    expect(status).toHaveAttribute("role", "status")
    const region = status.closest("[aria-busy='true']") as HTMLElement
    expect(region).not.toBeNull()
    expect(region).not.toHaveAttribute("role")
    expect(region).not.toHaveAttribute("aria-label")
    expect(screen.queryByRole("region")).not.toBeInTheDocument()
    expect(region.querySelectorAll("[data-shape][aria-hidden='true']").length).toBeGreaterThan(0)
    expect(region.querySelectorAll(".notification-placeholder")).toHaveLength(3)
    expect(within(region).getByRole("status")).toHaveClass("sr-only")
    expect(within(region).getByRole("status")).toHaveTextContent("Loading notifications")
    expect(screen.queryByText("No notifications yet")).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("is where a signed-in user lands from the old home path", async () => {
    stubApi({ [listPath]: listOf([], 0) })

    renderAt("/")

    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/notifications")
  })

  test("lists the notifications in the order served, with the device and the day", async () => {
    stubApi({ [listPath]: listOf([signIn, loggedOut], 1) })

    renderAt("/notifications")

    const rows = await screen.findAllByRole("listitem")
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent("New sign-in")
    expect(rows[0]).toHaveTextContent("Pixel 8 signed in to your account.")
    expect(rows[0]).toHaveTextContent("Dec 9, 2020")
    expect(rows[1]).toHaveTextContent("Device logged out")
    expect(rows[1]).toHaveTextContent("iPhone was logged out from Safari on macOS.")
  })

  test("shows Unknown device for a missing label", async () => {
    stubApi({ [listPath]: listOf([{ ...signIn, deviceLabel: null }], 0) })

    renderAt("/notifications")

    expect(await screen.findByText("Unknown device signed in to your account.")).toBeInTheDocument()
  })

  test("marks the unread ones as new and not the read ones", async () => {
    stubApi({ [listPath]: listOf([signIn, loggedOut], 1) })

    renderAt("/notifications")

    const [unreadRow, readRow] = await screen.findAllByRole("listitem")
    expect(within(unreadRow as HTMLElement).getByText("New")).toBeInTheDocument()
    expect(unreadRow).toHaveTextContent("Unread, New sign-in")
    expect(within(readRow as HTMLElement).queryByText("New")).not.toBeInTheDocument()
  })

  test("closes the list with the 50 most recent footer", async () => {
    stubApi({ [listPath]: listOf([signIn], 0) })

    renderAt("/notifications")

    expect(await screen.findByText("Showing your 50 most recent notifications.")).toBeInTheDocument()
  })

  test("marks everything read once shown and keeps the new markers on screen", async () => {
    const fetch = stubApi({ [listPath]: listOf([signIn], 1) })

    renderAt("/notifications")

    await screen.findByText("New")
    await waitFor(() => expect(callsTo(fetch, readPath, "POST")).toHaveLength(1))
    expect(screen.getByText("New")).toBeInTheDocument()
  })

  test("does not mark anything read when nothing is unread", async () => {
    const fetch = stubApi({ [listPath]: listOf([loggedOut], 0) })

    renderAt("/notifications")

    await screen.findByText("Device logged out")
    expect(callsTo(fetch, readPath)).toHaveLength(0)
  })

  test("takes the count off the Notifications tab once read", async () => {
    stubApi({ [listPath]: listOf([signIn], 2) })
    renderAt("/settings")
    expect(await screen.findByRole("link", { name: "Notifications, 2 unread" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("link", { name: "Notifications, 2 unread" }))
    await screen.findByRole("heading", { level: 1, name: "Notifications" })
    await screen.findByText("New")
    fireEvent.click(screen.getByRole("link", { name: "Settings" }))

    await waitFor(() => expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument())
    expect(screen.queryByRole("link", { name: /unread/ })).not.toBeInTheDocument()
  })

  test("does not show read notifications as new again when the page is visited again", async () => {
    let read = false
    const fetch = stubApi({
      [listPath]: () => Response.json({ items: [{ ...signIn, read }], unreadCount: read ? 0 : 1 }),
      [readPath]: () => {
        read = true
        return new Response(null, { status: 204 })
      },
    })
    renderAt("/notifications")
    await screen.findByText("New")
    await waitFor(() => expect(read).toBe(true))

    fireEvent.click(screen.getByRole("link", { name: "Settings" }))
    await screen.findByRole("button", { name: "Log out" })
    fireEvent.click(screen.getByRole("link", { name: "Notifications" }))

    await screen.findByText("Pixel 8 signed in to your account.")
    await waitFor(() => expect(callsTo(fetch, listPath).length).toBeGreaterThanOrEqual(2))
    expect(screen.queryByText("New")).not.toBeInTheDocument()
  })

  test("refetches when the tab becomes visible and marks the new arrivals read", async () => {
    let served = listOf([loggedOut], 0)
    const fetch = stubApi({ [listPath]: () => served() })
    renderAt("/notifications")
    await screen.findByText("Device logged out")
    served = listOf([signIn, loggedOut], 1)

    act(hideTabThenShowIt)

    expect(await screen.findByText("Pixel 8 signed in to your account.")).toBeInTheDocument()
    await waitFor(() => expect(callsTo(fetch, readPath, "POST")).toHaveLength(1))
  })

  test("shows the empty state with no notifications", async () => {
    stubApi({ [listPath]: listOf([], 0) })

    renderAt("/notifications")

    expect(await screen.findByText("No notifications yet")).toBeInTheDocument()
    expect(screen.getByText("New sign-ins and devices logged out of your account show up here.")).toBeInTheDocument()
    expect(screen.queryByRole("list")).not.toBeInTheDocument()
  })

  test("shows an error when the list cannot load", async () => {
    stubApi({ [listPath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })

    renderAt("/notifications")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("signs out when the session is no longer valid", async () => {
    stubApi({ [listPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })

    renderAt("/notifications")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })

  test("shows Today and Yesterday with the time for recent notifications", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 13, 20, 0) })
    const today = new Date(2026, 11, 13, 14, 2).toISOString()
    const yesterday = new Date(2026, 11, 12, 18, 40).toISOString()
    stubApi({ [listPath]: listOf([{ ...signIn, createdAt: today }, { ...loggedOut, createdAt: yesterday }], 0) })

    renderAt("/notifications")

    const [first, second] = await screen.findAllByRole("listitem")
    expect(first).toHaveTextContent("Today, 14:02")
    expect(second).toHaveTextContent("Yesterday, 18:40")
    vi.useRealTimers()
  })
})

describe("TopNavigation in the app", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows Notifications and Settings tabs with the current one marked", async () => {
    stubApi({ [listPath]: listOf([], 0) })

    renderAt("/notifications")

    const nav = await screen.findByRole("navigation", { name: "Main" })
    expect(within(nav).getByRole("link", { name: "Notifications" })).toHaveAttribute("aria-current", "page")
    expect(within(nav).getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current")
  })

  test("shows the profile initials on the Settings tab when there is no photo", async () => {
    stubApi({ [listPath]: listOf([], 0) })

    renderAt("/notifications")

    await waitFor(() => expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Settings" })).toHaveTextContent("AL"))
  })

  test("is not shown to a signed-out visitor", () => {
    localStorage.clear()
    stubApi()

    renderAt("/login")

    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument()
  })

  describe("live signal", () => {
    // The list the server would answer with, changed by the test as the account changes elsewhere.
    const serve = (items: readonly object[], unreadCount: number) => {
      let current = { items, unreadCount }
      stubApi({ [listPath]: () => Response.json(current) })
      return (next: { items: readonly object[]; unreadCount: number }) => {
        current = next
      }
    }
    const signal = () => act(() => FakeEventSource.instances[0]?.emit("notifications", "{}"))

    beforeEach(() => {
      installFakeEventSource()
    })

    test("shows the new count on the Notifications tab from another page", async () => {
      const change = serve([], 0)
      renderAt("/settings")
      await screen.findByRole("link", { name: "Notifications" })
      change({ items: [signIn], unreadCount: 3 })

      signal()

      expect(await screen.findByRole("link", { name: "Notifications, 3 unread" })).toBeInTheDocument()
    })

    test("shows 99+ above 99 unread", async () => {
      const change = serve([], 0)
      renderAt("/settings")
      await screen.findByRole("link", { name: "Notifications" })
      change({ items: [signIn], unreadCount: 120 })

      signal()

      expect(await screen.findByRole("link", { name: "Notifications, 120 unread" })).toHaveTextContent("99+")
    })

    test("hides the badge once the notifications were read elsewhere", async () => {
      const change = serve([signIn], 2)
      renderAt("/settings")
      await screen.findByRole("link", { name: "Notifications, 2 unread" })
      change({ items: [{ ...signIn, read: true }], unreadCount: 0 })

      signal()

      await waitFor(() => expect(screen.queryByRole("link", { name: /unread/ })).not.toBeInTheDocument())
    })

    test("lists the new notification as new on the Notifications page and marks it read", async () => {
      const change = serve([loggedOut], 0)
      const fetch = vi.mocked(globalThis.fetch) as unknown as ReturnType<typeof stubApi>
      renderAt("/notifications")
      await screen.findByText("Device logged out")
      change({ items: [signIn, loggedOut], unreadCount: 1 })

      signal()

      expect(await screen.findByText("Pixel 8 signed in to your account.")).toBeInTheDocument()
      expect(screen.getByText("New")).toBeInTheDocument()
      await waitFor(() => expect(callsTo(fetch, readPath, "POST")).toHaveLength(1))
      expect(screen.queryByRole("link", { name: /unread/ })).not.toBeInTheDocument()
    })

    test("keeps the badge and shows no error when the stream fails", async () => {
      serve([signIn], 2)
      renderAt("/settings")
      await screen.findByRole("link", { name: "Notifications, 2 unread" })

      act(() => FakeEventSource.instances[0]?.fail(false))

      expect(screen.getByRole("link", { name: "Notifications, 2 unread" })).toBeInTheDocument()
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })

    test("keeps the badge and the focus refetch without EventSource", async () => {
      vi.stubGlobal("EventSource", undefined)
      const change = serve([signIn], 2)
      renderAt("/settings")
      await screen.findByRole("link", { name: "Notifications, 2 unread" })
      change({ items: [signIn], unreadCount: 5 })

      act(hideTabThenShowIt)

      expect(await screen.findByRole("link", { name: "Notifications, 5 unread" })).toBeInTheDocument()
    })
  })
})
