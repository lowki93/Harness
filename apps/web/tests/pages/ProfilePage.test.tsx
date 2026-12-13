import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { installFakeEventSource, openSources } from "../support/fake-event-source"

type Handler = (request: Request) => Response | Promise<Response>

const mePath = "/api/v1/users/me"
const profilePath = "/api/v1/users/me/profile"
const uploadPath = "/api/v1/users/me/avatar/upload"
const avatarPath = "/api/v1/users/me/avatar"
const storageHost = "bucket.r2.example.com"
const photoUrl = "https://cdn.example.com/avatars/u1/new.png"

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
  const fetch = vi.fn(async (request: Request | string, _init?: RequestInit) => {
    const url = new URL(request instanceof Request ? request.url : String(request))
    const pathname = url.pathname
    const override = overrides[pathname]
    if (url.host === storageHost) return overrides[storageHost]?.(request as Request) ?? new Response(null, { status: 200 })
    if (override) return override(request as Request)
    if (pathname === uploadPath) return Response.json({ uploadUrl: `https://${storageHost}/avatars/u1/new.png?sig=1`, key: "avatars/u1/new.png", expiresAt: "2026-12-06T10:05:00Z" })
    if (pathname === avatarPath && (request as Request).method === "PUT") {
      profile = { ...profile, avatarUrl: photoUrl }
      return Response.json(profile)
    }
    if (pathname === avatarPath && (request as Request).method === "DELETE") {
      profile = { ...profile, avatarUrl: null }
      return new Response(null, { status: 204 })
    }
    if (pathname === mePath) return Response.json(profile)
    if (pathname === profilePath) {
      const body = (await (request as Request).clone().json()) as { username: string | null; fullName: string | null }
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

const pathOf = (request: Request | string) => new URL(request instanceof Request ? request.url : request).pathname

const saves = (fetch: ReturnType<typeof stubApi>) => fetch.mock.calls.filter(([request]) => pathOf(request) === profilePath)

const photoCalls = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.filter(([request]) => [uploadPath, avatarPath].includes(pathOf(request)) || new URL(request instanceof Request ? request.url : request).host === storageHost)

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
const photoFile = (type = "image/png", size = 1000) => {
  const file = new File(["x"], "me", { type })
  Object.defineProperty(file, "size", { value: size })
  return file
}
const pick = (file: File) => fireEvent.change(screen.getByLabelText("Choose photo"), { target: { files: [file] } })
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

  test("saves both fields in one request and goes back to the Signed-in screen showing the saved profile", async () => {
    const fetch = stubApi()
    await openPage()

    type("Username", "KEVIN_B")
    type("Full name", "Kevin Bacon")
    fireEvent.click(save())

    expect(await screen.findByText("Kevin Bacon")).toBeInTheDocument()
    expect(window.location.pathname).toBe("/settings")
    expect(saves(fetch)).toHaveLength(1)
    expect(await (saves(fetch)[0]?.[0] as Request).json()).toEqual({ username: "kevin_b", fullName: "Kevin Bacon" })
  })

  test("shows the Save spinner and stays on Profile while the save is pending", async () => {
    let finish: (response: Response) => void = () => {}
    const pending = new Promise<Response>((resolve) => {
      finish = resolve
    })
    stubApi(ada, { [profilePath]: () => pending })
    await openPage()

    type("Full name", "Ada King")
    fireEvent.click(save())

    await waitFor(() => expect(save()).toHaveAttribute("aria-busy", "true"))
    expect(save().querySelector("[data-spinner]")).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/profile")
    finish(Response.json({ ...ada, fullName: "Ada King" }))
    await waitFor(() => expect(window.location.pathname).toBe("/settings"))
  })

  test("clears a field that is emptied, sending null", async () => {
    const fetch = stubApi()
    await openPage()

    type("Full name", "   ")
    fireEvent.click(save())

    await waitFor(() => expect(saves(fetch)).toHaveLength(1))
    expect(await (saves(fetch)[0]?.[0] as Request).json()).toEqual({ username: "ada", fullName: null })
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
    expect(window.location.pathname).toBe("/account/profile")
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
    expect(window.location.pathname).toBe("/account/profile")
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

  describe("photo", () => {
    const withPhoto = { ...ada, avatarUrl: "https://cdn.example.com/avatars/u1/old.png" }

    test("uploads a picked PNG and shows the new photo only after the upload is confirmed", async () => {
      const fetch = stubApi()
      await openPage()

      pick(photoFile("image/png"))

      await waitFor(() => expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", photoUrl))
      expect(photoCalls(fetch).map(([request]) => pathOf(request))).toEqual([uploadPath, "/avatars/u1/new.png", avatarPath])
      expect(await screen.findByText("Photo updated")).toHaveAttribute("role", "status")
    })

    test("keeps the old photo while the storage put is still pending", async () => {
      let finishPut = () => {}
      stubApi(withPhoto, { [storageHost]: () => new Promise<Response>((resolve) => { finishPut = () => resolve(new Response(null, { status: 200 })) }) })
      await openPage()

      pick(photoFile())

      expect(await screen.findByText("Uploading photo…")).toBeInTheDocument()
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
      finishPut()
      await waitFor(() => expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", photoUrl))
    })

    test("shows a spinner and disables the photo actions during the upload", async () => {
      let finishPut = () => {}
      stubApi(withPhoto, { [storageHost]: () => new Promise<Response>((resolve) => { finishPut = () => resolve(new Response(null, { status: 200 })) }) })
      await openPage()

      pick(photoFile())

      await screen.findByText("Uploading photo…")
      expect(document.querySelector("[data-spinner]")).not.toBeNull()
      expect(screen.getByRole("button", { name: "Change photo" })).toHaveAttribute("aria-disabled", "true")
      expect(screen.getByRole("button", { name: "Remove photo" })).toHaveAttribute("aria-disabled", "true")
      finishPut()
      await waitFor(() => expect(screen.getByRole("button", { name: "Change photo" })).toHaveAttribute("aria-disabled", "false"))
      expect(document.querySelector("[data-spinner]")).toBeNull()
    })

    test.each([
      ["a HEIC file", photoFile("image/heic"), "Choose a JPEG, PNG or WebP photo"],
      ["a file over 5 MB", photoFile("image/jpeg", 5 * 1024 * 1024 + 1), "Photos can be up to 5 MB"],
    ])("shows the limit for %s, sends no request and keeps the avatar", async (_name, file, message) => {
      const fetch = stubApi(withPhoto)
      await openPage()
      const before = fetch.mock.calls.length

      pick(file)

      expect(await screen.findByRole("alert")).toHaveTextContent(message)
      expect(fetch.mock.calls.length).toBe(before)
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
    })

    test("keeps the old avatar and shows a message when the storage put is rejected, then retry succeeds", async () => {
      let rejecting = true
      stubApi(withPhoto, { [storageHost]: () => new Response("denied", { status: rejecting ? 403 : 200 }) })
      await openPage()

      pick(photoFile())

      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update your photo, try again")
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
      rejecting = false
      fireEvent.click(screen.getByRole("button", { name: "Try again" }))
      await waitFor(() => expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", photoUrl))
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })

    test("keeps the old avatar when the storage put cannot reach the network", async () => {
      stubApi(withPhoto, { [storageHost]: () => Promise.reject(new TypeError("offline")) })
      await openPage()

      pick(photoFile())

      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update your photo, try again")
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
    })

    test("keeps the old avatar when the confirm step fails", async () => {
      stubApi(withPhoto, { [avatarPath]: () => Response.json({ code: "avatar_not_uploaded" }, { status: 400 }) })
      await openPage()

      pick(photoFile())

      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update your photo, try again")
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
    })

    test("says Too many attempts when the upload is throttled", async () => {
      stubApi(withPhoto, { [uploadPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
      await openPage()

      pick(photoFile())

      expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts")
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
    })

    test("renders Remove photo as the destructive link variant", async () => {
      stubApi(withPhoto)
      await openPage()

      expect(screen.getByRole("button", { name: "Remove photo" })).toHaveAttribute("data-variant", "danger-link")
    })

    test("renders Change photo as the accent link variant", async () => {
      stubApi(withPhoto)
      await openPage()

      expect(screen.getByRole("button", { name: "Change photo" })).toHaveAttribute("data-variant", "accent-link")
    })

    test("asks Remove photo? and shows the initials after confirming", async () => {
      const fetch = stubApi(withPhoto)
      await openPage()

      fireEvent.click(screen.getByRole("button", { name: "Remove photo" }))
      expect(await screen.findByRole("dialog", { name: "Remove photo?" })).toBeInTheDocument()
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove photo" }))

      await waitFor(() => expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL"))
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      expect(fetch.mock.calls.some(([request]) => pathOf(request) === avatarPath && (request as Request).method === "DELETE")).toBe(true)
    })

    test("leaves the photo and sends nothing when the removal is cancelled", async () => {
      const fetch = stubApi(withPhoto)
      await openPage()
      const before = fetch.mock.calls.length

      fireEvent.click(screen.getByRole("button", { name: "Remove photo" }))
      fireEvent.click(await screen.findByRole("button", { name: "Cancel" }))

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
      expect(fetch.mock.calls.length).toBe(before)
    })

    test("keeps the photo and shows a message when the removal fails", async () => {
      stubApi(withPhoto, { [avatarPath]: () => Response.json({ code: "storage_unavailable" }, { status: 503 }) })
      await openPage()

      fireEvent.click(screen.getByRole("button", { name: "Remove photo" }))
      fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove photo" }))

      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update your photo, try again")
      expect(screen.getByRole("img", { name: "Profile photo" })).toHaveAttribute("src", withPhoto.avatarUrl)
    })

    test("offers no Remove photo when there is no photo", async () => {
      stubApi()
      await openPage()

      expect(screen.getByRole("button", { name: "Change photo" })).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Remove photo" })).not.toBeInTheDocument()
    })
  })
})

describe("ProfilePage live updates", () => {
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    installFakeEventSource()
  })

  const push = (profile: Profile) => act(() => openSources()[0]?.emitProfile(profile))

  test("shows every new value in untouched fields", async () => {
    stubApi()
    await openPage()

    push({ ...ada, username: "countess", fullName: "Ada King" })

    await waitFor(() => expect(screen.getByLabelText("Username")).toHaveValue("countess"))
    expect(screen.getByLabelText("Full name")).toHaveValue("Ada King")
  })

  test("keeps an edited field and updates the untouched one", async () => {
    stubApi()
    await openPage()
    type("Full name", "Ada B")

    push({ ...ada, username: "countess", fullName: "Ada King" })

    await waitFor(() => expect(screen.getByLabelText("Username")).toHaveValue("countess"))
    expect(screen.getByLabelText("Full name")).toHaveValue("Ada B")
  })

  test("saves the user's edited value together with the field that arrived", async () => {
    const fetch = stubApi()
    await openPage()
    type("Full name", "Ada B")
    push({ ...ada, username: "countess" })
    await waitFor(() => expect(screen.getByLabelText("Username")).toHaveValue("countess"))

    fireEvent.click(save())

    await waitFor(() => expect(saves(fetch)).toHaveLength(1))
    const body = await (saves(fetch)[0]?.[0] as Request).clone().json()
    expect(body).toEqual({ username: "countess", fullName: "Ada B" })
  })

  test("keeps focus where it was and adds no live region", async () => {
    stubApi()
    await openPage()
    const field = screen.getByLabelText("Full name")
    field.focus()
    const regions = document.querySelectorAll("[aria-live]").length
    const statuses = screen.getAllByRole("status").length

    push({ ...ada, username: "countess" })
    await waitFor(() => expect(screen.getByLabelText("Username")).toHaveValue("countess"))

    expect(field).toHaveFocus()
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(regions)
    expect(screen.getAllByRole("status")).toHaveLength(statuses)
  })

  test("shows a removed photo as the initials", async () => {
    stubApi({ ...ada, avatarUrl: photoUrl })
    await openPage()

    push({ ...ada, avatarUrl: null })

    await waitFor(() => expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL"))
  })
})
