import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const stravaPath = "/api/v1/strava"
const activitiesPath = "/api/v1/strava/activities"
const created = { id: "9", name: "Morning run", sportType: "Run", startDate: "2026-12-17T09:30:00Z", distance: 8420, elapsedTime: 2650, private: false }
const older = { id: "1", name: "Older ride", sportType: "Ride", startDate: "2026-12-10T09:30:00Z", distance: 20000, elapsedTime: 3600, private: false }

// A stateful API: the list shows what was created, newest first.
const stubApi = (overrides: Record<string, Handler> = {}) => {
  const list = [older]
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const override = overrides[`${request.method} ${pathname}`]
    if (override) return override(request)
    if (pathname === stravaPath) return Response.json({ status: "connected" })
    if (pathname === activitiesPath && request.method === "POST") {
      list.unshift(created)
      return Response.json(created, { status: 201 })
    }
    if (pathname === activitiesPath) return Response.json({ activities: list })
    if (pathname === "/api/v1/users/me") return Response.json({ email: "ada@example.com" })
    if (pathname === "/api/v1/users/me/notifications") return Response.json({ items: [], unreadCount: 0 })
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const posts = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.map(([request]) => request).filter((request) => request.method === "POST" && new URL(request.url).pathname === activitiesPath)

const renderForm = () => {
  window.history.replaceState(null, "", "/activities/new")
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

const fillValid = () => {
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Morning run " } })
  fireEvent.change(screen.getByLabelText("Sport"), { target: { value: "Run" } })
  fireEvent.change(screen.getByLabelText("Duration"), { target: { value: "0:44:10" } })
  fireEvent.change(screen.getByLabelText("Distance (km, optional)"), { target: { value: "8.42" } })
  fireEvent.change(screen.getByLabelText("Description (optional)"), { target: { value: "Easy pace." } })
}

const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }))

describe("AddActivityPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    sessionStorage.clear()
    // Local 09:30:15 on 17 Dec 2026, in whatever zone the tests run; only the clock is faked.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(2026, 11, 17, 9, 30, 15))
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-60)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  test("shows the labelled fields with the start defaulting to now and a Back link to the list", async () => {
    stubApi()

    renderForm()

    expect(await screen.findByRole("heading", { level: 1, name: "Add activity" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Back/ })).toHaveAttribute("href", "/activities")
    expect(screen.getByLabelText("Start date and time")).toHaveValue("2026-12-17T09:30")
    expect(screen.getByLabelText("Name")).toHaveValue("")
    expect(screen.getByLabelText("Duration")).toHaveAttribute("placeholder", "h:mm:ss")
    expect(screen.getByLabelText("Distance (km, optional)")).toBeInTheDocument()
    expect(screen.getByLabelText("Description (optional)")).toBeInTheDocument()
    const sports = screen.getAllByRole("option").map((option) => option.textContent)
    expect(sports).toEqual(["Choose a sport", "Run", "Ride", "Swim", "Walk", "Hike", "Workout", "Weight Training", "Yoga"])
    expect(screen.getByRole("option", { name: "Weight Training" })).toHaveValue("WeightTraining")
  })

  test("shows no error on untouched fields", async () => {
    stubApi()

    renderForm()

    await screen.findByRole("heading", { name: "Add activity" })
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows a field's error when leaving an edited invalid field, and clears it once the value is valid", async () => {
    stubApi()
    renderForm()
    const name = await screen.findByLabelText("Name")

    fireEvent.change(name, { target: { value: "x" } })
    fireEvent.change(name, { target: { value: "" } })
    fireEvent.blur(name)

    expect(screen.getByText("Enter a name.")).toBeInTheDocument()
    expect(name).toHaveAttribute("aria-invalid", "true")
    expect(name).toHaveAccessibleDescription("Enter a name.")
    fireEvent.change(name, { target: { value: "Run" } })
    expect(screen.queryByText("Enter a name.")).not.toBeInTheDocument()
  })

  test("does not show an error when leaving a field that was never edited", async () => {
    stubApi()
    renderForm()
    const name = await screen.findByLabelText("Name")

    fireEvent.blur(name)

    expect(screen.queryByText("Enter a name.")).not.toBeInTheDocument()
  })

  test("shows the error of every invalid field on Save and sends nothing", async () => {
    const fetch = stubApi()
    renderForm()
    await screen.findByLabelText("Name")
    fireEvent.change(screen.getByLabelText("Start date and time"), { target: { value: "2027-01-05T09:30" } })
    fireEvent.change(screen.getByLabelText("Duration"), { target: { value: "0:00:00" } })
    fireEvent.change(screen.getByLabelText("Distance (km, optional)"), { target: { value: "-2" } })

    save()

    expect(await screen.findByText("Enter a name.")).toBeInTheDocument()
    expect(screen.getByText("Choose a sport.")).toBeInTheDocument()
    expect(screen.getByText("Start can't be in the future.")).toBeInTheDocument()
    expect(screen.getByText("Enter a duration greater than zero, like 0:45:00.")).toBeInTheDocument()
    expect(screen.getByText("Distance can't be negative.")).toBeInTheDocument()
    expect(posts(fetch)).toHaveLength(0)
    expect(window.location.pathname).toBe("/activities/new")
  })

  test("creates the activity, sending the start with the User's own offset, and lands on the list with it on top", async () => {
    const fetch = stubApi()
    renderForm()
    await screen.findByLabelText("Name")
    fillValid()

    save()

    await waitFor(() => expect(window.location.pathname).toBe("/activities"))
    await screen.findByText("Older ride")
    const items = screen.getAllByRole("listitem")
    expect(items[0]).toHaveTextContent("Morning run")
    expect(items[1]).toHaveTextContent("Older ride")
    expect(await posts(fetch)[0]?.json()).toEqual({
      name: "Morning run",
      sportType: "Run",
      startDate: "2026-12-17T09:30:00+01:00",
      elapsedTime: 2650,
      distance: 8420,
      description: "Easy pace.",
    })
  })

  test("sends only the required fields when the optional ones are blank", async () => {
    const fetch = stubApi()
    renderForm()
    await screen.findByLabelText("Name")
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Yoga" } })
    fireEvent.change(screen.getByLabelText("Sport"), { target: { value: "Yoga" } })
    fireEvent.change(screen.getByLabelText("Duration"), { target: { value: "1:00:00" } })

    save()

    await waitFor(() => expect(posts(fetch)).toHaveLength(1))
    expect(await posts(fetch)[0]?.json()).toEqual({ name: "Yoga", sportType: "Yoga", startDate: "2026-12-17T09:30:00+01:00", elapsedTime: 3600 })
  })

  test("shows the unavailable banner and keeps every field when Strava is unreachable", async () => {
    stubApi({ [`POST ${activitiesPath}`]: () => Response.json({ code: "strava_unavailable" }, { status: 503 }) })
    renderForm()
    await screen.findByLabelText("Name")
    fillValid()

    save()

    expect(await screen.findByText("Strava is unavailable right now. Try again.")).toBeInTheDocument()
    expect(window.location.pathname).toBe("/activities/new")
    expect(screen.getByLabelText("Name")).toHaveValue("  Morning run ")
    expect(screen.getByLabelText("Sport")).toHaveValue("Run")
    expect(screen.getByLabelText("Start date and time")).toHaveValue("2026-12-17T09:30")
    expect(screen.getByLabelText("Duration")).toHaveValue("0:44:10")
    expect(screen.getByLabelText("Distance (km, optional)")).toHaveValue("8.42")
    expect(screen.getByLabelText("Description (optional)")).toHaveValue("Easy pace.")
  })

  test("saves again after a failure", async () => {
    let calls = 0
    const fetch = stubApi({
      [`POST ${activitiesPath}`]: () => {
        calls += 1
        return calls === 1 ? Response.json({ code: "strava_unavailable" }, { status: 503 }) : Response.json(created, { status: 201 })
      },
    })
    renderForm()
    await screen.findByLabelText("Name")
    fillValid()
    save()
    await screen.findByText("Strava is unavailable right now. Try again.")

    save()

    await waitFor(() => expect(window.location.pathname).toBe("/activities"))
    expect(posts(fetch)).toHaveLength(2)
  })

  test.each(["strava_connection_ended", "strava_not_connected"])("goes back to Activities, not connected, with the ended message on %s", async (code) => {
    let gone = false
    const fetch = stubApi({
      [`GET ${stravaPath}`]: () => Response.json(gone ? { status: "disconnected", authorizeUrl: "https://www.strava.com/oauth/authorize?client_id=1" } : { status: "connected" }),
      [`POST ${activitiesPath}`]: () => {
        gone = true
        return Response.json({ code }, { status: 409 })
      },
    })
    renderForm()
    await screen.findByLabelText("Name")
    fillValid()

    save()

    expect(await screen.findByRole("button", { name: "Connect with Strava" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/activities")
    expect(screen.getByText("Your Strava connection has ended. Connect again.")).toBeInTheDocument()
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument()
    expect(fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === "/api/v1/auth/log-out")).toHaveLength(0)
  })

  test.each([
    ["disconnected", { status: "disconnected", authorizeUrl: "https://www.strava.com/oauth/authorize?client_id=1" }],
    ["unavailable", { status: "unavailable" }],
  ])("leaves /activities/new for Activities when Strava is %s", async (_name, status) => {
    stubApi({ [`GET ${stravaPath}`]: () => Response.json(status) })

    renderForm()

    await waitFor(() => expect(window.location.pathname).toBe("/activities"))
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument()
  })

  test("shows the length errors for a 256-character name and a 2001-character description", async () => {
    const fetch = stubApi()
    renderForm()
    await screen.findByLabelText("Name")
    fillValid()
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "a".repeat(256) } })
    fireEvent.change(screen.getByLabelText("Description (optional)"), { target: { value: "a".repeat(2001) } })
    fireEvent.blur(screen.getByLabelText("Description (optional)"))

    expect(screen.getByText("Description can be up to 2000 characters.")).toBeInTheDocument()
    save()

    expect(await screen.findByText("Name can be up to 255 characters.")).toBeInTheDocument()
    expect(posts(fetch)).toHaveLength(0)
  })

  test("signs out on a 401", async () => {
    stubApi({ [`POST ${activitiesPath}`]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderForm()
    await screen.findByLabelText("Name")
    fillValid()

    save()

    expect(await screen.findByLabelText("Email")).toBeInTheDocument()
  })

  test("shows the new activity on top of the list the User came from before the list reloads", async () => {
    let calls = 0
    stubApi({
      [`GET ${activitiesPath}`]: () => {
        calls += 1
        return calls === 1 ? Response.json({ activities: [older] }) : new Promise<Response>(() => {})
      },
    })
    window.history.replaceState(null, "", "/activities")
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <App />
      </QueryClientProvider>,
    )
    await screen.findByText("Older ride")
    fireEvent.click(screen.getByRole("button", { name: "Add activity" }))
    await screen.findByLabelText("Name")
    fillValid()

    save()

    await waitFor(() => expect(window.location.pathname).toBe("/activities"))
    const items = await screen.findAllByRole("listitem")
    expect(items[0]).toHaveTextContent("Morning run")
    expect(items[1]).toHaveTextContent("Older ride")
  })

  describe("a create still in flight when the User signs out", () => {
    const adas = { ...created, id: "a1", name: "Ada's private run", private: true }
    const bobs = { ...older, id: "b1", name: "Bob ride" }

    // Ada saves (the POST is held), leaves for Settings, logs out; Bob logs in and opens Activities.
    const adaSavesThenBobOpensActivities = async (answer: () => Response) => {
      let current = "ada"
      let release: (response: Response) => void = () => {}
      const held = new Promise<Response>((resolve) => {
        release = resolve
      })
      const fetch = stubApi({
        [`GET ${activitiesPath}`]: () => Response.json({ activities: current === "ada" ? [older] : [bobs] }),
        [`POST ${activitiesPath}`]: () => held,
        "POST /api/v1/auth/log-out": () => new Response(null, { status: 204 }),
        "POST /api/v1/auth/log-in": () => {
          current = "bob"
          return Response.json({ token: "t", email: "bob@example.com" })
        },
      })
      renderForm()
      await screen.findByLabelText("Name")
      fillValid()
      save()
      await waitFor(() => expect(posts(fetch)).toHaveLength(1))

      fireEvent.click(screen.getByRole("link", { name: /Settings/ }))
      fireEvent.click(await screen.findByRole("button", { name: "Log out" }))
      fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "bob@example.com" } })
      fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
      fireEvent.click(screen.getByRole("button", { name: "Log in" }))
      await waitFor(() => expect(screen.queryByLabelText("Email")).not.toBeInTheDocument())
      fireEvent.click(await screen.findByRole("link", { name: "Activities" }))
      await screen.findByText("Bob ride")

      release(answer())
      // Let the held answer settle through the mutation before looking.
      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    test("never puts the first User's new activity in the next User's list", async () => {
      await adaSavesThenBobOpensActivities(() => Response.json(adas, { status: 201 }))

      expect(screen.queryByText("Ada's private run")).not.toBeInTheDocument()
      expect(screen.getByText("Bob ride")).toBeInTheDocument()
      expect(window.location.pathname).toBe("/activities")
    })

    test("a late 401 from the first User's create does not sign the next User out", async () => {
      await adaSavesThenBobOpensActivities(() => Response.json({ code: "session_expired" }, { status: 401 }))

      expect(screen.queryByLabelText("Email")).not.toBeInTheDocument()
      expect(screen.getByText("Bob ride")).toBeInTheDocument()
    })
  })
})
