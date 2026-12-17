import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { stravaActivitiesKey, stravaKey } from "../../src/services/requests/strava"

type Handler = (request: Request) => Response | Promise<Response>

const stravaPath = "/api/v1/strava"
const connectionPath = "/api/v1/strava/connection"
const activitiesPath = "/api/v1/strava/activities"
const authorizeUrl = "https://www.strava.com/oauth/authorize?client_id=1&scope=read"
const disconnected = { status: "disconnected", authorizeUrl }
const connected = { status: "connected" }
const stateKey = "harness.strava-state"
const saveState = (state: string, email = "ada@example.com") => sessionStorage.setItem(stateKey, JSON.stringify({ state, email }))
const storedState = () => {
  const raw = sessionStorage.getItem(stateKey)
  return raw === null ? null : (JSON.parse(raw) as { state: string }).state
}

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === activitiesPath) return Response.json({ activities: [] })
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
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
  return queryClient
}

const requestsTo = (fetch: ReturnType<typeof stubApi>, method: string, path: string) =>
  fetch.mock.calls.map(([request]) => request).filter((request) => request.method === method && new URL(request.url).pathname === path)

// The page leaves for Strava through location.assign: observed here, never followed.
const stubAssign = () => {
  const real = window.location
  const assign = vi.fn()
  vi.stubGlobal("location", {
    get pathname() {
      return real.pathname
    },
    get search() {
      return real.search
    },
    assign,
  })
  return assign
}

const openMenu = async () => {
  const button = await screen.findByRole("button", { name: "More actions" })
  fireEvent.click(button)
  return button
}

describe("ActivitiesPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test("shows the Activities title and a Main navigation with Activities current", async () => {
    stubApi({ [stravaPath]: () => Response.json(connected) })

    renderAt("/activities")

    expect(await screen.findByRole("heading", { level: 1, name: "Activities" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Activities" })).toHaveAttribute("aria-current", "page")
  })

  test("shows a loading status while the connection state is read", async () => {
    stubApi({ [stravaPath]: () => new Promise<Response>(() => {}) })

    renderAt("/activities")

    expect(await screen.findByText("Loading Strava")).toHaveAttribute("role", "status")
    expect(screen.queryByRole("button", { name: "Connect with Strava" })).not.toBeInTheDocument()
  })

  test("says Strava is not available and offers no button when the server has no Strava app", async () => {
    stubApi({ [stravaPath]: () => Response.json({ status: "unavailable" }) })

    renderAt("/activities")

    expect(await screen.findByText("Strava is not available.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Connect with Strava" })).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("explains Strava and shows the Connect with Strava image button when not connected", async () => {
    stubApi({ [stravaPath]: () => Response.json(disconnected) })

    renderAt("/activities")

    expect(await screen.findByText("Connect your Strava account")).toBeInTheDocument()
    const button = screen.getByRole("button", { name: "Connect with Strava" })
    const image = within(button).getByRole("img", { name: "Connect with Strava" })
    expect(image).toHaveAttribute("src", "/strava/connect-with-strava.svg")
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument()
  })

  test("saves a random state and goes to the authorize URL carrying it when Connect is clicked", async () => {
    stubApi({ [stravaPath]: () => Response.json(disconnected) })
    renderAt("/activities")
    const button = await screen.findByRole("button", { name: "Connect with Strava" })
    const assign = stubAssign()

    fireEvent.click(button)

    const state = storedState()
    expect(state).toBeTruthy()
    expect(assign).toHaveBeenCalledWith(`${authorizeUrl}&state=${encodeURIComponent(state ?? "")}`)
  })

  test("posts the code and scope on a return with the matching state, strips the query and shows connected", async () => {
    saveState("s1")
    let isConnected = false
    const fetch = stubApi({
      [stravaPath]: () => Response.json(isConnected ? connected : disconnected),
      [connectionPath]: () => {
        isConnected = true
        return new Response(null, { status: 204 })
      },
    })

    renderAt("/activities?state=s1&code=abc&scope=read,activity:read_all,activity:write")

    expect(await screen.findByText("Connected to Strava")).toBeInTheDocument()
    const posts = requestsTo(fetch, "POST", connectionPath)
    expect(posts).toHaveLength(1)
    await expect(posts[0]?.json()).resolves.toEqual({ code: "abc", scope: "read,activity:read_all,activity:write" })
    expect(window.location.search).toBe("")
    expect(window.location.pathname).toBe("/activities")
    expect(sessionStorage.getItem(stateKey)).toBeNull()
  })

  test("shows Strava connection cancelled and posts nothing on error=access_denied", async () => {
    saveState("s1")
    const fetch = stubApi({ [stravaPath]: () => Response.json(disconnected) })

    renderAt("/activities?state=s1&error=access_denied")

    expect(await screen.findByText("Strava connection cancelled.")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
    expect(requestsTo(fetch, "POST", connectionPath)).toHaveLength(0)
    expect(window.location.search).toBe("")
  })

  test.each([
    ["a mismatched state", "?state=other&code=abc&scope=read"],
    ["no state", "?code=abc&scope=read"],
  ])("posts nothing and shows the cancelled message on %s", async (_name, query) => {
    saveState("s1")
    const fetch = stubApi({ [stravaPath]: () => Response.json(disconnected) })

    renderAt(`/activities${query}`)

    expect(await screen.findByText("Strava connection cancelled.")).toBeInTheDocument()
    expect(requestsTo(fetch, "POST", connectionPath)).toHaveLength(0)
    expect(window.location.search).toBe("")
  })

  test("shows the permission message and the connect button on strava_scope_missing", async () => {
    saveState("s1")
    stubApi({
      [stravaPath]: () => Response.json(disconnected),
      [connectionPath]: () => Response.json({ code: "strava_scope_missing" }, { status: 400 }),
    })

    renderAt("/activities?state=s1&code=abc&scope=read")

    expect(await screen.findByRole("alert")).toHaveTextContent("Harness needs permission to read and create your activities.")
    expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
    expect(window.location.search).toBe("")
  })

  test("shows the generic message when the connection cannot be saved", async () => {
    saveState("s1")
    stubApi({
      [stravaPath]: () => Response.json(disconnected),
      [connectionPath]: () => Promise.reject(new TypeError("network down")),
    })

    renderAt("/activities?state=s1&code=abc&scope=read,activity:read_all,activity:write")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("shows Connected to Strava, Add activity and a More actions button when connected", async () => {
    stubApi({ [stravaPath]: () => Response.json(connected) })

    renderAt("/activities")

    expect(await screen.findByText("Connected to Strava")).toBeInTheDocument()
    const button = screen.getByRole("button", { name: "More actions" })
    expect(button).toHaveAttribute("aria-haspopup", "menu")
    expect(button).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("button", { name: "Connect with Strava" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Add activity" })).toBeInTheDocument()
  })

  test("opens a menu holding Disconnect and moves focus into it", async () => {
    stubApi({ [stravaPath]: () => Response.json(connected) })
    renderAt("/activities")

    const button = await openMenu()

    expect(button).toHaveAttribute("aria-expanded", "true")
    const item = within(screen.getByRole("menu", { name: "More actions" })).getByRole("menuitem", { name: "Disconnect" })
    expect(document.activeElement).toBe(item)
  })

  test("opens the menu from the keyboard and closes it with Escape, giving focus back to the button", async () => {
    stubApi({ [stravaPath]: () => Response.json(connected) })
    renderAt("/activities")
    const button = await screen.findByRole("button", { name: "More actions" })
    button.focus()

    fireEvent.keyDown(button, { key: "ArrowDown" })
    const menu = screen.getByRole("menu", { name: "More actions" })
    fireEvent.keyDown(menu, { key: "Escape" })

    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    expect(button).toHaveAttribute("aria-expanded", "false")
    expect(document.activeElement).toBe(button)
  })

  test("closes the menu when a click lands outside it", async () => {
    stubApi({ [stravaPath]: () => Response.json(connected) })
    renderAt("/activities")
    await openMenu()

    fireEvent.mouseDown(document.body)

    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  test("asks for confirmation on Disconnect, then deletes the connection and shows not connected", async () => {
    let isConnected = true
    const fetch = stubApi({
      [stravaPath]: () => Response.json(isConnected ? connected : disconnected),
      [connectionPath]: () => {
        isConnected = false
        return new Response(null, { status: 204 })
      },
    })
    renderAt("/activities")
    await openMenu()

    fireEvent.click(screen.getByRole("menuitem", { name: "Disconnect" }))

    const dialog = screen.getByRole("dialog", { name: "Disconnect Strava?" })
    expect(requestsTo(fetch, "DELETE", connectionPath)).toHaveLength(0)
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }))

    expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
    expect(requestsTo(fetch, "DELETE", connectionPath)).toHaveLength(1)
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByText("Connected to Strava")).not.toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Activities" })))
  })

  test("changes nothing and sends nothing when the confirmation is cancelled", async () => {
    const fetch = stubApi({ [stravaPath]: () => Response.json(connected) })
    renderAt("/activities")
    const button = await openMenu()
    fireEvent.click(screen.getByRole("menuitem", { name: "Disconnect" }))

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.getByText("Connected to Strava")).toBeInTheDocument()
    expect(requestsTo(fetch, "DELETE", connectionPath)).toHaveLength(0)
    expect(document.activeElement).toBe(button)
  })

  test("keeps the dialog off and shows the error when the disconnect fails", async () => {
    stubApi({
      [stravaPath]: () => Response.json(connected),
      [connectionPath]: () => Response.json({ code: "internal_error" }, { status: 500 }),
    })
    renderAt("/activities")
    await openMenu()
    fireEvent.click(screen.getByRole("menuitem", { name: "Disconnect" }))

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Disconnect" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.getByText("Connected to Strava")).toBeInTheDocument()
  })

  test("reads the connection from the API on each open, so another session's connection shows", async () => {
    let current: unknown = disconnected
    const fetch = stubApi({ [stravaPath]: () => Response.json(current) })
    renderAt("/activities")
    expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("link", { name: /Settings/ }))
    await screen.findByRole("button", { name: "Log out" })
    current = connected
    fireEvent.click(screen.getByRole("link", { name: "Activities" }))

    expect(await screen.findByText("Connected to Strava")).toBeInTheDocument()
    expect(requestsTo(fetch, "GET", stravaPath)).toHaveLength(2)
  })

  test("shows an error banner when the status cannot be read", async () => {
    stubApi({ [stravaPath]: () => Promise.reject(new TypeError("network down")) })

    renderAt("/activities")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("signs out on a 401 from the status", async () => {
    stubApi({ [stravaPath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })

    renderAt("/activities")

    expect(await screen.findByText("Your session has expired, please log in again")).toBeInTheDocument()
  })

  test("signs out on a 401 when saving the connection", async () => {
    saveState("s1")
    stubApi({
      [stravaPath]: () => Response.json(disconnected),
      [connectionPath]: () => Response.json({ code: "session_expired" }, { status: 401 }),
    })

    renderAt("/activities?state=s1&code=abc&scope=read,activity:read_all,activity:write")

    expect(await screen.findByText("Your session has expired, please log in again")).toBeInTheDocument()
  })

  test("signs out on a 401 when disconnecting", async () => {
    stubApi({
      [stravaPath]: () => Response.json(connected),
      [connectionPath]: () => Response.json({ code: "session_expired" }, { status: 401 }),
    })
    renderAt("/activities")
    await openMenu()
    fireEvent.click(screen.getByRole("menuitem", { name: "Disconnect" }))

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Disconnect" }))

    expect(await screen.findByText("Your session has expired, please log in again")).toBeInTheDocument()
  })

  test("posts nothing when the pending state was started by another user", async () => {
    saveState("s1", "ada@example.com")
    localStorage.setItem("harness.email", "bob@example.com")
    const fetch = stubApi({ [stravaPath]: () => Response.json(disconnected) })

    renderAt("/activities?state=s1&code=abc&scope=read,activity:read_all,activity:write")

    expect(await screen.findByText("Strava connection cancelled.")).toBeInTheDocument()
    expect(requestsTo(fetch, "POST", connectionPath)).toHaveLength(0)
  })

  test("forgets the pending state when the user signs out", async () => {
    stubApi({ [stravaPath]: () => Response.json(disconnected), "/api/v1/auth/log-out": () => new Response(null, { status: 204 }) })
    renderAt("/activities")
    const connect = await screen.findByRole("button", { name: "Connect with Strava" })
    const assign = stubAssign()
    fireEvent.click(connect)
    expect(assign).toHaveBeenCalled()
    expect(storedState()).toBeTruthy()

    fireEvent.click(screen.getByRole("link", { name: /Settings/ }))
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }))

    await screen.findByLabelText("Email")
    expect(sessionStorage.getItem(stateKey)).toBeNull()
  })

  test("never shows the previous user's Strava state after signing out and in as someone else", async () => {
    let current = "ada"
    stubApi({
      [stravaPath]: () => Response.json(current === "ada" ? connected : disconnected),
      "/api/v1/auth/log-out": () => new Response(null, { status: 204 }),
      "/api/v1/auth/log-in": () => {
        current = "bob"
        return Response.json({ token: "t", email: "bob@example.com" })
      },
    })
    const queryClient = renderAt("/activities")
    expect(await screen.findByText("Connected to Strava")).toBeInTheDocument()
    // Stands for any Strava entry still cached when the user signs out (a later ticket's activities, say).
    queryClient.setQueryDefaults(stravaKey, { gcTime: Number.POSITIVE_INFINITY })

    fireEvent.click(screen.getByRole("link", { name: /Settings/ }))
    const logOut = await screen.findByRole("button", { name: "Log out" })
    queryClient.setQueryData(stravaKey, connected)
    fireEvent.click(logOut)
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "bob@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Log in" }))
    await waitFor(() => expect(screen.queryByLabelText("Email")).not.toBeInTheDocument())
    expect(queryClient.getQueryData(stravaKey)).toBeUndefined()
    window.history.replaceState(null, "", "/activities")
    fireEvent.click(await screen.findByRole("link", { name: "Activities" }))

    expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
    expect(screen.queryByText("Connected to Strava")).not.toBeInTheDocument()
  })

  describe("activity list", () => {
    const run = { id: "1", name: "Morning run", sportType: "Run", startDate: new Date(2026, 11, 17, 7, 30).toISOString(), distance: 8420, elapsedTime: 2650, private: false }
    const ride = { id: "2", name: "Evening ride", sportType: "WeightTraining", startDate: new Date(2026, 11, 16, 12, 0).toISOString(), distance: 0, elapsedTime: 3723, private: true }

    test("shows a labelled placeholder while the list loads", async () => {
      stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => new Promise<Response>(() => {}) })

      renderAt("/activities")

      expect(await screen.findByText("Loading activities")).toHaveAttribute("role", "status")
      expect(screen.queryByText("No activities yet")).not.toBeInTheDocument()
    })

    test("shows each activity with its name, sport, local date, km and h:mm:ss", async () => {
      stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => Response.json({ activities: [run, ride] }) })

      renderAt("/activities")

      const items = await screen.findAllByRole("listitem")
      expect(items).toHaveLength(2)
      expect(items[0]).toHaveTextContent("Morning run")
      expect(items[0]).toHaveTextContent("Run")
      expect(items[0]).toHaveTextContent("Dec 17, 2026, 07:30")
      expect(items[0]).toHaveTextContent("8.42 km")
      expect(items[0]).toHaveTextContent("0:44:10")
      expect(items[1]).toHaveTextContent("Evening ride")
      expect(items[1]).toHaveTextContent("Weight Training")
      expect(items[1]).toHaveTextContent("0.00 km")
      expect(items[1]).toHaveTextContent("1:02:03")
    })

    test("shows No activities yet when the list is empty", async () => {
      stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => Response.json({ activities: [] }) })

      renderAt("/activities")

      expect(await screen.findByText("No activities yet")).toBeInTheDocument()
    })

    test("shows Powered by Strava next to the activity data", async () => {
      stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => Response.json({ activities: [run] }) })

      renderAt("/activities")

      const mark = await screen.findByRole("img", { name: "Powered by Strava" })
      expect(mark).toHaveAttribute("src", "/strava/powered-by-strava.svg")
    })

    test("asks the API for the list again on each open", async () => {
      const fetch = stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => Response.json({ activities: [run] }) })
      renderAt("/activities")
      await screen.findByText("Morning run")

      fireEvent.click(screen.getByRole("link", { name: /Settings/ }))
      await screen.findByRole("button", { name: "Log out" })
      fireEvent.click(screen.getByRole("link", { name: "Activities" }))

      expect(await screen.findByText("Morning run")).toBeInTheDocument()
      await waitFor(() => expect(requestsTo(fetch, "GET", activitiesPath)).toHaveLength(2))
    })

    test("shows activity names as plain text, never as HTML", async () => {
      const hostile = { ...run, name: "<img src=x alt=injected><b>bold</b>" }
      stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => Response.json({ activities: [hostile] }) })

      renderAt("/activities")

      expect(await screen.findByText("<img src=x alt=injected><b>bold</b>")).toBeInTheDocument()
      expect(screen.queryByAltText("injected")).not.toBeInTheDocument()
    })

    test("has an Add activity button in the title row that opens the form", async () => {
      stubApi({ [stravaPath]: () => Response.json(connected) })
      renderAt("/activities")

      fireEvent.click(await screen.findByRole("button", { name: "Add activity" }))

      expect(window.location.pathname).toBe("/activities/new")
      expect(await screen.findByRole("heading", { level: 1, name: "Add activity" })).toBeInTheDocument()
    })

    test("shows the unavailable banner with a Retry that reloads the list", async () => {
      let calls = 0
      const fetch = stubApi({
        [stravaPath]: () => Response.json(connected),
        [activitiesPath]: () => {
          calls += 1
          return calls === 1 ? Response.json({ code: "strava_unavailable" }, { status: 503 }) : Response.json({ activities: [run] })
        },
      })
      renderAt("/activities")

      expect(await screen.findByText("Strava is unavailable right now. Try again.")).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "Retry" }))

      expect(await screen.findByText("Morning run")).toBeInTheDocument()
      expect(screen.queryByText("Strava is unavailable right now. Try again.")).not.toBeInTheDocument()
      expect(requestsTo(fetch, "GET", activitiesPath)).toHaveLength(2)
    })

    test("goes back to not connected with the ended message, without signing out, on strava_connection_ended", async () => {
      let ended = false
      const fetch = stubApi({
        [stravaPath]: () => Response.json(ended ? disconnected : connected),
        [activitiesPath]: () => {
          ended = true
          return Response.json({ code: "strava_connection_ended" }, { status: 409 })
        },
      })
      renderAt("/activities")

      expect(await screen.findByText("Your Strava connection has ended. Connect again.")).toBeInTheDocument()
      expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Add activity" })).not.toBeInTheDocument()
      expect(screen.queryByLabelText("Email")).not.toBeInTheDocument()
      expect(requestsTo(fetch, "POST", "/api/v1/auth/log-out")).toHaveLength(0)
      expect(screen.getByRole("heading", { level: 1, name: "Activities" })).toBeInTheDocument()
    })

    test("reads strava_not_connected on the list like an ended connection", async () => {
      let gone = false
      stubApi({
        [stravaPath]: () => Response.json(gone ? disconnected : connected),
        [activitiesPath]: () => {
          gone = true
          return Response.json({ code: "strava_not_connected" }, { status: 409 })
        },
      })
      renderAt("/activities")

      expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
      expect(screen.getByText("Your Strava connection has ended. Connect again.")).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument()
    })

    test("offers a Retry, not an endless placeholder, when the status re-read after an ended connection fails", async () => {
      let reads = 0
      stubApi({
        [stravaPath]: () => {
          reads += 1
          if (reads === 1) return Response.json(connected)
          return reads === 2 ? Response.json({ code: "strava_unavailable" }, { status: 503 }) : Response.json(disconnected)
        },
        [activitiesPath]: () => Response.json({ code: "strava_connection_ended" }, { status: 409 }),
      })
      renderAt("/activities")

      const retry = await screen.findByRole("button", { name: "Retry" })
      expect(screen.queryByText("Loading Strava")).not.toBeInTheDocument()
      fireEvent.click(retry)

      expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
    })

    test("shows four placeholder rows while the list loads", async () => {
      stubApi({ [stravaPath]: () => Response.json(connected), [activitiesPath]: () => new Promise<Response>(() => {}) })

      renderAt("/activities")
      await screen.findByText("Loading activities")

      expect(document.body.querySelectorAll(".activity-list li")).toHaveLength(4)
    })

    test("keeps Retry inside the banner, and a click shows the list loading again", async () => {
      let calls = 0
      stubApi({
        [stravaPath]: () => Response.json(connected),
        [activitiesPath]: () => {
          calls += 1
          return calls === 1 ? Response.json({ code: "strava_unavailable" }, { status: 503 }) : new Promise<Response>(() => {})
        },
      })
      renderAt("/activities")
      const banner = await screen.findByRole("alert")

      fireEvent.click(within(banner).getByRole("button", { name: "Retry" }))

      expect(await screen.findByText("Loading activities")).toBeInTheDocument()
    })

    test("signs out on a 401 from the list", async () => {
      stubApi({
        [stravaPath]: () => Response.json(connected),
        [activitiesPath]: () => Response.json({ code: "session_expired" }, { status: 401 }),
      })
      renderAt("/activities")

      expect(await screen.findByLabelText("Email")).toBeInTheDocument()
    })

    test("never renders the previous user's activities after signing out and in as someone else", async () => {
      const ada = { ...run, id: "a", name: "Ada's secret run" }
      let current = "ada"
      stubApi({
        [stravaPath]: () => Response.json(connected),
        [activitiesPath]: () => (current === "ada" ? Response.json({ activities: [ada] }) : new Promise<Response>(() => {})),
        "/api/v1/auth/log-out": () => new Response(null, { status: 204 }),
        "/api/v1/auth/log-in": () => {
          current = "bob"
          return Response.json({ token: "t", email: "bob@example.com" })
        },
      })
      const queryClient = renderAt("/activities")
      expect(await screen.findByText("Ada's secret run")).toBeInTheDocument()
      // Whatever the page unmounting would drop, an entry still cached must go with the sign-out.
      queryClient.setQueryDefaults(stravaActivitiesKey, { gcTime: Number.POSITIVE_INFINITY })

      fireEvent.click(screen.getByRole("link", { name: /Settings/ }))
      const logOut = await screen.findByRole("button", { name: "Log out" })
      queryClient.setQueryData(stravaActivitiesKey, { activities: [ada] })
      fireEvent.click(logOut)
      fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "bob@example.com" } })
      fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
      fireEvent.click(screen.getByRole("button", { name: "Log in" }))
      await waitFor(() => expect(screen.queryByLabelText("Email")).not.toBeInTheDocument())
      expect(queryClient.getQueryData(stravaActivitiesKey)).toBeUndefined()
      fireEvent.click(await screen.findByRole("link", { name: "Activities" }))

      expect(await screen.findByText("Loading activities")).toBeInTheDocument()
      expect(screen.queryByText("Ada's secret run")).not.toBeInTheDocument()
    })
  })
})
