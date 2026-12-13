import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const settingsPath = "/api/v1/users/me/notification-settings"

const allOn = {
  newSignIn: { email: true, push: true },
  deviceLoggedOut: { email: true, push: true },
}

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === "/api/v1/users/me") return Response.json({ email: "ada@example.com" })
    if (pathname === "/api/v1/users/me/notifications") return Response.json({ items: [], unreadCount: 0 })
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

const putsTo = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.map(([request]) => request).filter((request) => request.method === "PUT" && new URL(request.url).pathname === settingsPath)

const names = [
  "New sign-in by email",
  "New sign-in by push",
  "Device logged out by email",
  "Device logged out by push",
]

describe("NotificationSettingsPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the four switches, all on for a user who never changed them", async () => {
    stubApi({ [settingsPath]: () => Response.json(allOn) })

    renderAt("/settings/notifications")

    for (const name of names) {
      expect(await screen.findByRole("switch", { name })).toHaveAttribute("aria-checked", "true")
    }
  })

  test("shows each switch where the server has it", async () => {
    stubApi({ [settingsPath]: () => Response.json({ newSignIn: { email: true, push: false }, deviceLoggedOut: { email: false, push: true } }) })

    renderAt("/settings/notifications")

    expect(await screen.findByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-checked", "false")
    expect(screen.getByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("switch", { name: "Device logged out by email" })).toHaveAttribute("aria-checked", "false")
    expect(screen.getByRole("switch", { name: "Device logged out by push" })).toHaveAttribute("aria-checked", "true")
  })

  test("lays the switches out under Email and Push columns", async () => {
    stubApi({ [settingsPath]: () => Response.json(allOn) })

    renderAt("/settings/notifications")

    await screen.findByRole("switch", { name: "New sign-in by email" })
    expect(screen.getByRole("columnheader", { name: "Email" })).toBeInTheDocument()
    expect(screen.getByRole("columnheader", { name: "Push" })).toBeInTheDocument()
    expect(screen.getByRole("rowheader", { name: /New sign-in/ })).toBeInTheDocument()
    expect(screen.getByRole("rowheader", { name: /Device logged out/ })).toBeInTheDocument()
  })

  test("saves the whole matrix at once when a switch is flipped", async () => {
    const fetch = stubApi({
      [settingsPath]: (request) =>
        request.method === "PUT" ? Response.json({ ...allOn, newSignIn: { email: false, push: true } }) : Response.json(allOn),
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))

    await waitFor(() => expect(putsTo(fetch)).toHaveLength(1))
    expect(await putsTo(fetch)[0]?.json()).toEqual({ ...allOn, newSignIn: { email: false, push: true } })
    expect(screen.getByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "false")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("returns the switch to its position and shows an error when the save fails", async () => {
    stubApi({
      [settingsPath]: (request) =>
        request.method === "PUT" ? Response.json({ code: "internal_error" }, { status: 500 }) : Response.json(allOn),
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "Device logged out by push" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.getByRole("switch", { name: "Device logged out by push" })).toHaveAttribute("aria-checked", "true")
  })

  test("returns the switch to its position when the save cannot reach the API", async () => {
    stubApi({
      [settingsPath]: (request) => (request.method === "PUT" ? Promise.reject(new TypeError("network down")) : Response.json(allOn)),
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by push" }))

    expect(await screen.findByRole("alert")).toBeInTheDocument()
    expect(screen.getByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-checked", "true")
  })

  test("clears the error when the next save succeeds", async () => {
    let failing = true
    stubApi({
      [settingsPath]: (request) => {
        if (request.method !== "PUT") return Response.json(allOn)
        return failing ? Response.json({ code: "internal_error" }, { status: 500 }) : Response.json(allOn)
      },
    })
    renderAt("/settings/notifications")
    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by push" }))
    await screen.findByRole("alert")
    failing = false

    fireEvent.click(screen.getByRole("switch", { name: "New sign-in by push" }))

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument())
  })

  test("says that push goes to Android devices", async () => {
    stubApi({ [settingsPath]: () => Response.json(allOn) })

    renderAt("/settings/notifications")

    expect(await screen.findByText("Push notifications are sent to the Harness app on your Android devices.")).toBeInTheDocument()
  })

  test("shows an error when the settings cannot load", async () => {
    stubApi({ [settingsPath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })

    renderAt("/settings/notifications")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.queryByRole("switch")).not.toBeInTheDocument()
  })

  test("Back returns to Settings", async () => {
    stubApi({ [settingsPath]: () => Response.json(allOn) })
    renderAt("/settings/notifications")

    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/settings")
  })

  test("is opened from the Notifications row on Settings", async () => {
    stubApi({ [settingsPath]: () => Response.json(allOn) })
    renderAt("/settings")

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }))

    expect(await screen.findByRole("switch", { name: "New sign-in by email" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/settings/notifications")
  })
})
