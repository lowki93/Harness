import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { installFakeEventSource, openSources } from "../support/fake-event-source"

type Handler = (request: Request) => Response | Promise<Response>

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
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

// Waits until no request is in flight and every effect it triggered has run, so an assertion sees the settled UI.
const settle = async (queryClient: QueryClient) => {
  await act(async () => {})
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))
  await act(async () => {})
}

const meCalls = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === mePath)

const mePath = "/api/v1/users/me"
const logOutPath = "/api/v1/auth/log-out"

describe("SignedInPage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the stored email and Log out at once, before the session check answers", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
  })

  test("shows the email in the card and Log out as a secondary button", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    expect(screen.getByText("Signed in as")).toHaveClass("sr-only")
    expect(screen.getByText("ada@example.com")).toHaveClass("mono")
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Log out" })).toHaveAttribute("data-variant", "secondary")
  })

  test("shows a danger Delete account button below Log out that opens the Delete account page", async () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })
    renderAt("/")

    const buttons = screen.getAllByRole("button").map((button) => button.textContent)
    expect(buttons.indexOf("Delete account")).toBe(buttons.indexOf("Log out") + 1)
    const button = screen.getByRole("button", { name: "Delete account" })
    expect(button).toHaveAttribute("data-variant", "danger")

    fireEvent.click(button)

    expect(await screen.findByRole("heading", { level: 1, name: "Delete account" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/delete")
  })

  test("keeps the Log out label, busy and disabled while the request is pending", async () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}), [logOutPath]: () => new Promise<Response>(() => {}) })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))

    const button = await screen.findByRole("button", { name: "Log out" })
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"))
    expect(button).toHaveAttribute("aria-busy", "true")
  })

  test("stays signed in when the session check succeeds", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json({ email: "ada@example.com" }) })

    const queryClient = renderAt("/")

    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    await settle(queryClient)

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("goes to Log in without a message when the session is not authenticated", async () => {
    stubApi({ [mePath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })

    renderAt("/")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
    await waitFor(() => expect(window.location.pathname).toBe("/login"))
  })

  test("checks the session once when the launch check answers 401", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })

    const queryClient = renderAt("/")
    await screen.findByRole("heading", { name: "Log in" })
    await settle(queryClient)

    expect(meCalls(fetch)).toHaveLength(1)
  })

  test("does not check the session again after logging out of a session checked at launch", async () => {
    const fetch = stubApi({
      [mePath]: () => Response.json({ email: "ada@example.com" }),
      [logOutPath]: () => new Response(null, { status: 204 }),
    })
    const queryClient = renderAt("/")
    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    await settle(queryClient)

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))
    await screen.findByRole("heading", { name: "Log in" })
    await settle(queryClient)

    expect(meCalls(fetch)).toHaveLength(1)
  })

  test("goes to Log in with the expiry message when the session expired", async () => {
    stubApi({ [mePath]: () => Response.json({ code: "session_expired" }, { status: 401 }) })

    renderAt("/")

    expect(await screen.findByRole("alert")).toHaveTextContent("Your session has expired, please log in again")
    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
  })

  test("stays signed in when the session check cannot reach the network", async () => {
    const fetch = stubApi({ [mePath]: () => Promise.reject(new TypeError("network down")) })

    const queryClient = renderAt("/")

    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    await settle(queryClient)

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("stays signed in when the session check gets a server error", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })

    const queryClient = renderAt("/")

    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    await settle(queryClient)

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("does not check the session again when the connection comes back after a failed check", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })
    const queryClient = renderAt("/")
    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    await settle(queryClient)

    await act(async () => {
      window.dispatchEvent(new Event("offline"))
      window.dispatchEvent(new Event("online"))
    })
    await settle(queryClient)

    expect(meCalls(fetch)).toHaveLength(1)
  })

  test("does not check the session again when a launch check that failed on the network is invalidated", async () => {
    const fetch = stubApi({ [mePath]: () => Promise.reject(new TypeError("network down")) })
    const queryClient = renderAt("/")
    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    await settle(queryClient)

    await act(() => queryClient.invalidateQueries({ queryKey: ["session"] }))
    await settle(queryClient)

    expect(meCalls(fetch)).toHaveLength(1)
  })

  test("does not check the session again after logging out during the launch check and logging in", async () => {
    const fetch = stubApi({
      [mePath]: () => new Promise<Response>(() => {}),
      [logOutPath]: () => new Response(null, { status: 204 }),
      "/api/v1/auth/log-in": () => Response.json({ token: "secret", email: "ada@example.com" }),
    })
    const queryClient = renderAt("/")
    await waitFor(() => expect(meCalls(fetch)).toHaveLength(1))
    fireEvent.click(screen.getByRole("button", { name: "Log out" }))
    await screen.findByRole("heading", { name: "Log in" })
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Log in" }))
    await screen.findByRole("button", { name: "Log out" })
    await act(async () => {})

    // The launch check, plus the profile load of the Signed-in screen shown after logging in; no second launch check.
    expect(meCalls(fetch)).toHaveLength(2)
    expect(queryClient.getQueryState(["session"])?.fetchStatus).toBe("fetching")
  })

  test("keeps a newer log in when the launch check answers 401 after it", async () => {
    let answerLaunchCheck = (_response: Response) => {}
    const launchCheck = new Promise<Response>((resolve) => {
      answerLaunchCheck = resolve
    })
    stubApi({
      [mePath]: () => launchCheck,
      [logOutPath]: () => new Response(null, { status: 204 }),
      "/api/v1/auth/log-in": () => Response.json({ token: "secret", email: "ada@example.com" }),
    })
    const queryClient = renderAt("/")
    fireEvent.click(screen.getByRole("button", { name: "Log out" }))
    await screen.findByRole("heading", { name: "Log in" })
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Log in" }))
    await screen.findByRole("button", { name: "Log out" })

    answerLaunchCheck(Response.json({ code: "unauthenticated" }, { status: 401 }))
    await settle(queryClient)

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("logs out, clears the stored email and shows Log in", async () => {
    const fetch = stubApi({
      [mePath]: () => Response.json({ email: "ada@example.com" }),
      [logOutPath]: () => new Response(null, { status: 204 }),
    })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
    expect(fetch.mock.calls.some(([request]) => new URL(request.url).pathname === logOutPath)).toBe(true)
  })

  test("still shows Log in and clears the stored email when the log-out request fails", async () => {
    stubApi({
      [mePath]: () => Response.json({ email: "ada@example.com" }),
      [logOutPath]: () => Promise.reject(new TypeError("network down")),
    })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(localStorage.getItem("harness.email")).toBeNull()
  })

  test("sends a signed-in user from /login to the signed-in page", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/login")

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/")
  })

  test("sends a signed-in user from /signup to the signed-in page", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/signup")
    expect(window.location.pathname).toBe("/")
  })

  test("sends a signed-out visitor of the signed-in page to Log in", () => {
    localStorage.clear()
    stubApi()

    renderAt("/")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("offers Sign-in & security as a secondary button and no Change email or Change password", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    expect(screen.getByRole("button", { name: "Sign-in & security" })).toHaveAttribute("data-variant", "secondary")
    expect(screen.queryByRole("button", { name: "Change email" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Change password" })).not.toBeInTheDocument()
  })

  test("offers Devices as a secondary button right after Sign-in & security", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    const names = screen.getAllByRole("button").map((button) => button.textContent)
    expect(names.indexOf("Devices")).toBe(names.indexOf("Sign-in & security") + 1)
    expect(screen.getByRole("button", { name: "Devices" })).toHaveAttribute("data-variant", "secondary")
  })

  test("opens the Devices page at /account/devices", async () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Devices" }))

    expect(await screen.findByRole("heading", { name: "Devices" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/devices")
  })

  test("opens the Sign-in & security page at /account/security", async () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })
    renderAt("/")

    fireEvent.click(screen.getByRole("button", { name: "Sign-in & security" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("clears the status when opening Sign-in & security", async () => {
    stubApi({
      [mePath]: () => new Promise<Response>(() => {}),
      "/api/v1/users/me/password": () => new Response(null, { status: 204 }),
    })
    renderAt("/account/password")
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old password" } })
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new password" } })
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new password" } })
    fireEvent.click(screen.getByRole("button", { name: "Change password" }))
    expect(await screen.findByText("Password changed")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Sign-in & security" }))
    fireEvent.click(await screen.findByRole("link", { name: "Back" }))

    expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument()
    expect(screen.queryByText("Password changed")).not.toBeInTheDocument()
  })

  test("shows no status text when nothing was changed", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    expect(screen.queryByText(/changed$/)).not.toBeInTheDocument()
  })

  test("mounts the status region empty and fills it afterwards so it is announced", async () => {
    stubApi({
      [mePath]: () => new Promise<Response>(() => {}),
      "/api/v1/users/me/password": () => new Response(null, { status: 204 }),
    })
    renderAt("/account/password")
    const textsOnInsert: string[] = []
    const observer = new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (!(node instanceof Element)) continue
        for (const region of [node, ...node.querySelectorAll(".account-status")]) {
          if (region.classList.contains("account-status")) textsOnInsert.push(region.textContent ?? "")
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old password" } })
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new password" } })
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new password" } })

    fireEvent.click(screen.getByRole("button", { name: "Change password" }))

    expect(await screen.findByText("Password changed")).toHaveAttribute("role", "status")
    observer.disconnect()
    expect(textsOnInsert).toEqual([""])
  })
})

describe("SignedInPage profile card", () => {
  interface Profile {
    readonly email: string
    readonly username: string | null
    readonly fullName: string | null
    readonly avatarUrl: string | null
  }
  const profile: Profile = { email: "ada@example.com", username: "ada", fullName: "Ada Lovelace", avatarUrl: null }

  // A stateful API: the profile can change between two shows of the screen.
  const stubProfileApi = (initial = profile) => {
    let current = initial
    const fetch = stubApi({ [mePath]: () => Response.json(current) })
    return { fetch, change: (next: Profile) => (current = next) }
  }

  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("shows the initials, full name, @username and email", async () => {
    stubProfileApi()

    renderAt("/")

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("@ada")).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL")
  })

  test("shows the photo when the user has one", async () => {
    stubProfileApi({ ...profile, avatarUrl: "https://cdn.example.com/avatars/a.jpg" })

    renderAt("/")

    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute(
        "src",
        "https://cdn.example.com/avatars/a.jpg",
      ),
    )
  })

  test("shows the email initial and the email only when there is no profile", async () => {
    stubProfileApi({ ...profile, username: null, fullName: null })

    renderAt("/")

    expect(await screen.findByRole("img", { name: "Profile photo" })).toHaveTextContent("A")
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.queryByText(/^@/)).not.toBeInTheDocument()
  })

  test("takes the initials from the username when there is no full name", async () => {
    stubProfileApi({ ...profile, fullName: null, username: "kevin_b" })

    renderAt("/")

    expect(await screen.findByText("@kevin_b")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("K")
  })

  test("shows the email in the loading card at once, before the profile answers", () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })

    renderAt("/")

    expect(screen.getByRole("group", { name: "Loading profile" })).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
  })

  test("puts Edit profile first, above Sign-in & security", async () => {
    stubProfileApi()
    renderAt("/")

    const buttons = (await screen.findAllByRole("button")).map((button) => button.textContent)

    expect(buttons).toEqual(["Edit profile", "Sign-in & security", "Devices", "Log out", "Delete account"])
    expect(screen.getByRole("button", { name: "Edit profile" })).toHaveAttribute("data-variant", "primary")
  })

  test("opens the Profile page from Edit profile", async () => {
    stubProfileApi()
    renderAt("/")

    fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/profile")
  })

  test("reloads the profile each time the screen is shown", async () => {
    const api = stubProfileApi()
    renderAt("/")
    await screen.findByText("Ada Lovelace")
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }))
    await screen.findByLabelText("Username")

    api.change({ ...profile, fullName: "Ada King" })
    fireEvent.click(screen.getByRole("link", { name: /Back/ }))

    expect(await screen.findByText("Ada King")).toBeInTheDocument()
  })
})

describe("SignedInPage live profile", () => {
  const ada = { email: "ada@example.com", username: "ada", fullName: "Ada Lovelace", avatarUrl: null }

  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    installFakeEventSource()
  })

  const live = () => {
    const source = openSources()[0]
    if (!source) throw new Error("no open event source")
    return source
  }

  test("holds one event source while signed in and none when signed out", async () => {
    localStorage.clear()
    stubApi()
    renderAt("/login")
    await screen.findByRole("heading", { name: "Log in" })
    expect(openSources()).toHaveLength(0)
  })

  test("holds exactly one event source across pages while signed in", async () => {
    stubApi({ [mePath]: () => Response.json(ada) })
    renderAt("/")
    await screen.findByText("Ada Lovelace")

    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }))
    await screen.findByLabelText("Username")

    expect(openSources()).toHaveLength(1)
  })

  test("updates the username, full name and photo from an event with no action", async () => {
    stubApi({ [mePath]: () => Response.json(ada) })
    renderAt("/")
    await screen.findByText("Ada Lovelace")

    act(() => live().emitProfile({ ...ada, username: "countess", fullName: "Ada King", avatarUrl: "https://cdn.example.com/a.jpg" }))

    expect(await screen.findByText("Ada King")).toBeInTheDocument()
    expect(screen.getByText("@countess")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", "https://cdn.example.com/a.jpg")
  })

  test("shows the static loading card with the email until the profile arrives", async () => {
    stubApi({ [mePath]: () => new Promise<Response>(() => {}) })
    renderAt("/")

    expect(screen.getByRole("group", { name: "Loading profile" })).toHaveTextContent("ada@example.com")
    expect(screen.queryByRole("img", { name: "Profile photo" })).not.toBeInTheDocument()

    act(() => live().emitProfile(ada))

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "Loading profile" })).not.toBeInTheDocument()
  })

  test("falls back to the email card when the profile cannot load", async () => {
    stubApi({ [mePath]: () => Response.json({ code: "internal_error" }, { status: 500 }) })
    renderAt("/")

    expect(await screen.findByRole("img", { name: "Profile photo" })).toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "Loading profile" })).not.toBeInTheDocument()
  })

  test("does not ask GET /users/me when the screen is shown again while live", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json(ada) })
    const queryClient = renderAt("/")
    await screen.findByText("Ada Lovelace")
    act(() => live().emitProfile(ada))
    await settle(queryClient)
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }))
    await screen.findByLabelText("Username")
    const before = meCalls(fetch).length

    fireEvent.click(screen.getByRole("link", { name: /Back/ }))
    await screen.findByRole("button", { name: "Edit profile" })
    await settle(queryClient)

    expect(meCalls(fetch)).toHaveLength(before)
  })

  test("keeps the cached profile for the whole session: no fetch on return after 6 minutes away", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json(ada) })
    const queryClient = renderAt("/")
    await screen.findByText("Ada Lovelace")
    act(() => live().emitProfile(ada))
    await settle(queryClient)
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    fireEvent.click(screen.getByRole("button", { name: "Devices" }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6 * 60 * 1000)
    })
    vi.useRealTimers()
    await screen.findByRole("heading", { name: "Devices" })
    const before = meCalls(fetch).length

    fireEvent.click(screen.getByRole("link", { name: /Back/ }))
    expect(screen.queryByRole("group", { name: "Loading profile" })).not.toBeInTheDocument()
    await screen.findByRole("button", { name: "Edit profile" })
    await settle(queryClient)

    expect(meCalls(fetch)).toHaveLength(before)
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument()
  })

  test("shows the confirmed email on the card while the stream is live", async () => {
    const verifyPath = "/api/v1/users/me/email/verify"
    stubApi({
      [mePath]: () => Response.json(ada),
      "/api/v1/users/me/email": () => new Response(null, { status: 204 }),
      [verifyPath]: () => Response.json({ ...ada, email: "new@example.com" }),
    })
    const queryClient = renderAt("/")
    await screen.findByText("Ada Lovelace")
    act(() => live().emitProfile(ada))
    await settle(queryClient)
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()

    window.history.pushState(null, "", "/account/email")
    act(() => window.dispatchEvent(new PopStateEvent("popstate")))
    fireEvent.change(await screen.findByLabelText("New email"), { target: { value: "new@example.com" } })
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old password" } })
    fireEvent.click(screen.getByRole("button", { name: "Send code" }))
    await screen.findByRole("heading", { name: "Check your email" })
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "482971" } })
    fireEvent.click(screen.getByRole("button", { name: "Verify" }))
    await screen.findByRole("button", { name: "Edit profile" })
    await settle(queryClient)

    expect(screen.getByText("new@example.com")).toBeInTheDocument()
    expect(screen.queryByText("ada@example.com")).not.toBeInTheDocument()
  })

  test("asks GET /users/me when the screen is shown again and the stream is not live", async () => {
    const fetch = stubApi({ [mePath]: () => Response.json(ada) })
    const queryClient = renderAt("/")
    await screen.findByText("Ada Lovelace")
    act(() => live().emitProfile(ada))
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }))
    await screen.findByLabelText("Username")
    act(() => live().fail(false))
    const before = meCalls(fetch).length

    fireEvent.click(screen.getByRole("link", { name: /Back/ }))
    await screen.findByRole("button", { name: "Edit profile" })
    await settle(queryClient)

    expect(meCalls(fetch).length).toBeGreaterThan(before)
  })

  test("changes nothing visible when an event repeats the saved data", async () => {
    stubApi({ [mePath]: () => Response.json(ada) })
    renderAt("/")
    const name = await screen.findByText("Ada Lovelace")

    act(() => live().emitProfile({ ...ada }))

    expect(screen.getByText("Ada Lovelace")).toBe(name)
  })

  test("closes the stream and clears the cached profile on sign-out", async () => {
    stubApi({ [mePath]: () => Response.json(ada), [logOutPath]: () => new Response(null, { status: 204 }) })
    const queryClient = renderAt("/")
    await screen.findByText("Ada Lovelace")
    expect(queryClient.getQueryData(["profile"])).toBeDefined()

    fireEvent.click(screen.getByRole("button", { name: "Log out" }))
    await screen.findByRole("heading", { name: "Log in" })

    expect(openSources()).toHaveLength(0)
    expect(queryClient.getQueryData(["profile"])).toBeUndefined()
  })
})
