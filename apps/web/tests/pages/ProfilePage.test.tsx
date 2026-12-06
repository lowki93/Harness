import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const profilePath = "/api/v1/users/me/profile"

interface Profile {
  readonly email: string
  readonly username: string | null
  readonly fullName: string | null
  readonly avatarUrl: string | null
}

const ada: Profile = { email: "ada@example.com", username: "ada", fullName: "Ada Lovelace", avatarUrl: null }

// A stateful API: GET /me reflects what PUT /profile saved. A taken or reserved username answers 409.
const stubApi = (initial: Profile = ada, overrides: Record<string, Handler> = {}) => {
  let profile = initial
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const override = overrides[pathname]
    if (override) return override(request)
    if (pathname === mePath) return Response.json(profile)
    if (pathname === profilePath) {
      const body = (await request.clone().json()) as { username: string | null; fullName: string | null }
      if (body.username === "taken") return Response.json({ code: "username_taken" }, { status: 409 })
      profile = { ...profile, username: body.username?.toLowerCase() ?? null, fullName: body.fullName }
      return Response.json(profile)
    }
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const saves = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === profilePath)

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

const openPage = async () => {
  renderAt("/account/profile")
  await screen.findByLabelText("Username")
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () => screen.getByRole("button", { name: "Save" })

describe("ProfilePage", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
  })

  test("prefills the username and full name and shows the initials avatar", async () => {
    stubApi()

    await openPage()

    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument()
    expect(screen.getByLabelText("Username")).toHaveValue("ada")
    expect(screen.getByLabelText("Full name")).toHaveValue("Ada Lovelace")
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL")
  })

  test("shows empty fields for a user with no profile", async () => {
    stubApi({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })

    await openPage()

    expect(screen.getByLabelText("Username")).toHaveValue("")
    expect(screen.getByLabelText("Full name")).toHaveValue("")
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("A")
  })

  test("has no password field", async () => {
    stubApi()

    await openPage()

    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
  })

  test("keeps Save disabled until a field changes and again when it is changed back", async () => {
    stubApi()
    await openPage()
    expect(save()).toHaveAttribute("aria-disabled", "true")

    type("Full name", "Ada King")
    expect(save()).toHaveAttribute("aria-disabled", "false")

    type("Full name", "Ada Lovelace")
    expect(save()).toHaveAttribute("aria-disabled", "true")
  })

  test("does not send a request when Save is pressed with nothing changed", async () => {
    const fetch = stubApi()
    await openPage()

    fireEvent.click(save())

    expect(saves(fetch)).toHaveLength(0)
  })

  test("saves both fields in one request and shows the saved lowercase username", async () => {
    const fetch = stubApi()
    await openPage()

    type("Username", "KEVIN_B")
    type("Full name", "Kevin Bacon")
    fireEvent.click(save())

    await waitFor(() => expect(screen.getByLabelText("Username")).toHaveValue("kevin_b"))
    expect(saves(fetch)).toHaveLength(1)
    expect(await saves(fetch)[0]?.[0].json()).toEqual({ username: "kevin_b", fullName: "Kevin Bacon" })
    expect(screen.getByLabelText("Full name")).toHaveValue("Kevin Bacon")
    await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"))
  })

  test("clears a field that is emptied, sending null", async () => {
    const fetch = stubApi()
    await openPage()

    type("Full name", "   ")
    fireEvent.click(save())

    await waitFor(() => expect(saves(fetch)).toHaveLength(1))
    expect(await saves(fetch)[0]?.[0].json()).toEqual({ username: "ada", fullName: null })
  })

  test("shows a field's rule error when leaving it, and clears it as soon as it is valid", async () => {
    stubApi()
    await openPage()

    type("Username", "a!")
    expect(screen.queryByText("Username must be 3 to 20 characters")).not.toBeInTheDocument()
    fireEvent.blur(screen.getByLabelText("Username"))

    expect(screen.getByLabelText("Username")).toHaveAccessibleDescription(expect.stringContaining("Username must be 3 to 20 characters"))
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true")

    type("Username", "ada_2")
    expect(screen.queryByText("Username must be 3 to 20 characters")).not.toBeInTheDocument()
  })

  test("never shows an error on a field the person has not edited", async () => {
    stubApi({ ...ada, fullName: "x".repeat(60) })
    await openPage()

    fireEvent.blur(screen.getByLabelText("Full name"))

    expect(screen.queryByText("Full name can be up to 50 characters")).not.toBeInTheDocument()
  })

  test("with one invalid field, sends nothing and shows each invalid field's own error", async () => {
    const fetch = stubApi()
    await openPage()

    type("Username", "ada.l")
    type("Full name", "x".repeat(51))
    fireEvent.click(save())

    expect(await screen.findByText("Username can only use a–z, 0–9, - and _")).toBeInTheDocument()
    expect(screen.getByText("Full name can be up to 50 characters")).toBeInTheDocument()
    expect(saves(fetch)).toHaveLength(0)
  })

  test("saves nothing when only the full name is invalid even though the username changed", async () => {
    const fetch = stubApi()
    await openPage()

    type("Username", "kevin_b")
    type("Full name", "x".repeat(51))
    fireEvent.click(save())

    expect(await screen.findByText("Full name can be up to 50 characters")).toBeInTheDocument()
    expect(screen.queryByText(/Username (must|can)/)).not.toBeInTheDocument()
    expect(saves(fetch)).toHaveLength(0)
  })

  test("shows That username's taken under the username when the server answers 409", async () => {
    stubApi()
    await openPage()

    type("Username", "taken")
    fireEvent.click(save())

    expect(await screen.findByText("That username's taken")).toBeInTheDocument()
    expect(screen.getByLabelText("Username")).toHaveAccessibleDescription(/That username's taken/)
    expect(screen.getByLabelText("Full name")).toHaveValue("Ada Lovelace")
  })

  test("clears the taken message when the username is edited", async () => {
    stubApi()
    await openPage()
    type("Username", "taken")
    fireEvent.click(save())
    await screen.findByText("That username's taken")

    type("Username", "takenx")

    expect(screen.queryByText("That username's taken")).not.toBeInTheDocument()
  })

  test("shows a banner when the save cannot reach the network", async () => {
    stubApi(ada, { [profilePath]: () => Promise.reject(new TypeError("network down")) })
    await openPage()

    type("Full name", "Ada King")
    fireEvent.click(save())

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
  })

  test("goes back to the Signed-in screen, which shows the saved profile", async () => {
    stubApi()
    await openPage()
    type("Full name", "Ada King")
    fireEvent.click(save())
    await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"))

    fireEvent.click(screen.getByRole("link", { name: /Back/ }))

    expect(await screen.findByText("Ada King")).toBeInTheDocument()
    expect(window.location.pathname).toBe("/")
  })

  test("goes to Log in when the session has expired", async () => {
    stubApi(ada, { [mePath]: () => Response.json({ code: "unauthenticated" }, { status: 401 }) })

    renderAt("/account/profile")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })

  test("sends a signed-out visitor to Log in", async () => {
    localStorage.clear()
    stubApi()

    renderAt("/account/profile")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })
})
