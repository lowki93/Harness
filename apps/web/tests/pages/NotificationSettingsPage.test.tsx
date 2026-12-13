import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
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

const getsTo = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.map(([request]) => request).filter((request) => request.method === "GET" && new URL(request.url).pathname === settingsPath)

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

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test("shows a busy block of placeholder rows and no switches while loading", async () => {
    stubApi({ [settingsPath]: () => new Promise<Response>(() => {}) })

    renderAt("/settings/notifications")

    const status = await screen.findByText("Loading settings")
    expect(status).toHaveAttribute("role", "status")
    const region = status.closest("[aria-busy='true']") as HTMLElement
    expect(region).not.toBeNull()
    expect(region).not.toHaveAttribute("role")
    expect(region).not.toHaveAttribute("aria-label")
    expect(screen.queryByRole("region")).not.toBeInTheDocument()
    expect(region.querySelectorAll("[data-shape='pill']")).toHaveLength(4)
    expect(region.querySelectorAll("[data-shape][aria-hidden='true']").length).toBeGreaterThan(0)
    expect(within(region).getByRole("status")).toHaveTextContent("Loading settings")
    expect(screen.queryByRole("switch")).not.toBeInTheDocument()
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
    let stored = allOn
    const fetch = stubApi({
      [settingsPath]: async (request) => {
        if (request.method === "PUT") stored = await request.clone().json()
        return Response.json(stored)
      },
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

  test("shows the error and puts the switch back when the save fails and the follow-up read never answers", async () => {
    let puts = 0
    stubApi({
      [settingsPath]: (request) => {
        if (request.method === "PUT") {
          puts += 1
          return Response.json({ code: "internal_error" }, { status: 500 })
        }
        return puts === 0 ? Response.json(allOn) : new Promise<Response>(() => {})
      },
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "Device logged out by push" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.getByRole("switch", { name: "Device logged out by push" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("switch", { name: "Device logged out by push" })).toHaveAttribute("aria-disabled", "false")
  })

  test("lets the switches be used again when the save succeeds and the follow-up read never answers", async () => {
    let puts = 0
    let hungReads = 0
    stubApi({
      [settingsPath]: async (request) => {
        if (request.method === "PUT") {
          puts += 1
          return Response.json({ ...allOn, newSignIn: { email: false, push: true } })
        }
        if (puts === 0) return Response.json(allOn)
        hungReads += 1
        return new Promise<Response>(() => {})
      },
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))

    await waitFor(() => expect(hungReads).toBe(1))
    await waitFor(() => expect(screen.getByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-disabled", "false"))
    expect(screen.getByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "false")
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

  test("keeps a saved switch when the tab refetches during the save, and a later flip does not undo it", async () => {
    let stored = allOn
    let releasePut: () => void = () => {}
    const fetch = stubApi({
      [settingsPath]: async (request) => {
        if (request.method === "PUT") {
          const body = await request.clone().json()
          await new Promise<void>((resolve) => {
            releasePut = resolve
          })
          stored = body
          return Response.json(stored)
        }
        return Response.json(stored)
      },
    })
    renderAt("/settings/notifications")
    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))
    await waitFor(() => expect(putsTo(fetch)).toHaveLength(1))

    const state = vi.spyOn(document, "visibilityState", "get")
    act(() => {
      state.mockReturnValue("hidden")
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
      state.mockReturnValue("visible")
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    })
    await act(async () => {
      releasePut()
    })

    await waitFor(() => expect(screen.getByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-disabled", "false"))
    await waitFor(() => expect(getsTo(fetch).length).toBeGreaterThanOrEqual(3))
    expect(screen.getByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "false")
    fireEvent.click(screen.getByRole("switch", { name: "Device logged out by push" }))
    await waitFor(() => expect(putsTo(fetch)).toHaveLength(2))
    expect(await putsTo(fetch)[1]?.json()).toEqual({ ...allOn, newSignIn: { email: false, push: true }, deviceLoggedOut: { email: true, push: false } })
  })

  test("does not let another flip start while a save is in flight", async () => {
    let releasePut: () => void = () => {}
    stubApi({
      [settingsPath]: async (request) => {
        if (request.method !== "PUT") return Response.json(allOn)
        await new Promise<void>((resolve) => {
          releasePut = resolve
        })
        return Response.json(allOn)
      },
    })
    renderAt("/settings/notifications")
    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))

    await waitFor(() => expect(screen.getByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-disabled", "true"))
    await act(async () => {
      releasePut()
    })
    await waitFor(() => expect(screen.getByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-disabled", "false"))
  })

  test("keeps keyboard focus on the switch that was pressed while it saves", async () => {
    let releasePut: () => void = () => {}
    stubApi({
      [settingsPath]: async (request) => {
        if (request.method !== "PUT") return Response.json(allOn)
        await new Promise<void>((resolve) => {
          releasePut = resolve
        })
        return Response.json({ ...allOn, newSignIn: { email: false, push: true } })
      },
    })
    renderAt("/settings/notifications")
    const pressed = await screen.findByRole("switch", { name: "New sign-in by email" })
    pressed.focus()

    fireEvent.click(pressed)

    await waitFor(() => expect(pressed).toHaveAttribute("aria-disabled", "true"))
    expect(pressed).not.toBeDisabled()
    expect(document.activeElement).toBe(pressed)
    await act(async () => {
      releasePut()
    })
    await waitFor(() => expect(pressed).toHaveAttribute("aria-disabled", "false"))
    expect(document.activeElement).toBe(pressed)
  })

  test("ignores a click on a switch while a save is in flight", async () => {
    let releasePut: () => void = () => {}
    const fetch = stubApi({
      [settingsPath]: async (request) => {
        if (request.method !== "PUT") return Response.json(allOn)
        await new Promise<void>((resolve) => {
          releasePut = resolve
        })
        return Response.json(allOn)
      },
    })
    renderAt("/settings/notifications")
    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))
    await waitFor(() => expect(putsTo(fetch)).toHaveLength(1))

    fireEvent.click(screen.getByRole("switch", { name: "New sign-in by push" }))
    await act(async () => {
      releasePut()
    })

    expect(putsTo(fetch)).toHaveLength(1)
  })

  test("puts the switch back when the save fails and the settings cannot be read again either", async () => {
    let apiDown = false
    const fetch = stubApi({
      [settingsPath]: (request) => {
        if (apiDown) return Promise.reject(new TypeError("network down"))
        if (request.method === "PUT") {
          apiDown = true
          return Promise.reject(new TypeError("network down"))
        }
        return Response.json(allOn)
      },
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by push" }))

    expect(await screen.findByRole("alert")).toBeInTheDocument()
    await waitFor(() => expect(getsTo(fetch)).toHaveLength(2))
    expect(screen.getByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-checked", "true")
  })

  test("never shows the previous user's switches after a save succeeds once they are gone", async () => {
    let releasePut: () => void = () => {}
    let releaseGraceGet: () => void = () => {}
    let loggedInAsGrace = false
    let putAnswered = false
    stubApi({
      "/api/v1/auth/log-in": () => {
        loggedInAsGrace = true
        return Response.json({ token: "secret", email: "grace@example.com" })
      },
      [settingsPath]: async (request) => {
        if (request.method === "PUT") {
          await new Promise<void>((resolve) => {
            releasePut = resolve
          })
          putAnswered = true
          return Response.json({ ...allOn, newSignIn: { email: false, push: true } })
        }
        if (!loggedInAsGrace) return Response.json(allOn)
        await new Promise<void>((resolve) => {
          releaseGraceGet = resolve
        })
        return Response.json({ newSignIn: { email: true, push: true }, deviceLoggedOut: { email: false, push: false } })
      },
    })
    renderAt("/settings/notifications")
    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))
    fireEvent.click(screen.getByRole("link", { name: "Back" }))
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }))
    await screen.findByRole("heading", { name: "Log in" })
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "grace@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Log in" }))
    await screen.findByRole("heading", { level: 1, name: "Notifications" })
    fireEvent.click(screen.getByRole("link", { name: "Settings" }))
    fireEvent.click(await screen.findByRole("button", { name: "Notifications" }))
    await screen.findByText("Loading settings")

    await act(async () => {
      releasePut()
    })
    await waitFor(() => expect(putAnswered).toBe(true))

    expect(screen.queryByRole("switch")).not.toBeInTheDocument()
    await act(async () => {
      releaseGraceGet()
    })
    expect(await screen.findByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "true")
  })

  test("never shows the previous user's switches after a save fails once they are gone", async () => {
    let releasePut: () => void = () => {}
    let releaseGraceGet: () => void = () => {}
    let loggedInAsGrace = false
    let putAnswered = false
    stubApi({
      "/api/v1/auth/log-in": () => {
        loggedInAsGrace = true
        return Response.json({ token: "secret", email: "grace@example.com" })
      },
      [settingsPath]: async (request) => {
        if (request.method === "PUT") {
          await new Promise<void>((resolve) => {
            releasePut = resolve
          })
          putAnswered = true
          return Response.json({ code: "internal_error" }, { status: 500 })
        }
        if (!loggedInAsGrace) return Response.json(allOn)
        await new Promise<void>((resolve) => {
          releaseGraceGet = resolve
        })
        return Response.json({ newSignIn: { email: false, push: false }, deviceLoggedOut: { email: false, push: false } })
      },
    })
    renderAt("/settings/notifications")
    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))
    fireEvent.click(screen.getByRole("link", { name: "Back" }))
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }))
    await screen.findByRole("heading", { name: "Log in" })
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "grace@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Log in" }))
    await screen.findByRole("heading", { level: 1, name: "Notifications" })
    fireEvent.click(screen.getByRole("link", { name: "Settings" }))
    fireEvent.click(await screen.findByRole("button", { name: "Notifications" }))
    await screen.findByText("Loading settings")

    await act(async () => {
      releasePut()
    })
    await waitFor(() => expect(putAnswered).toBe(true))

    expect(screen.queryByRole("switch")).not.toBeInTheDocument()
    await act(async () => {
      releaseGraceGet()
    })
    expect(await screen.findByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "false")
  })

  test("signs out when the settings load answers 401", async () => {
    stubApi({ [settingsPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })

    renderAt("/settings/notifications")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByText("Your session has expired, please log in again")).toBeInTheDocument()
  })

  test("signs out when a save answers 401", async () => {
    stubApi({
      [settingsPath]: (request) =>
        request.method === "PUT" ? Response.json({ code: "unauthenticated" }, { status: 401 }) : Response.json(allOn),
    })
    renderAt("/settings/notifications")

    fireEvent.click(await screen.findByRole("switch", { name: "New sign-in by email" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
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
