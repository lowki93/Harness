import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { fakeAttestation, fakeAttestationOnTheWire, installFakeCredentials, removeFakeCredentials } from "../support/fake-credentials"

type Handler = (request: Request) => Response | Promise<Response>

const optionsPath = "/api/v1/users/me/passkeys/registration-options"
const passkeysPath = "/api/v1/users/me/passkeys"

const options = {
  challenge: "Y2hhbGxlbmdl",
  rp: { name: "Harness", id: "example.com" },
  user: { id: "dXNlcg", name: "ada@example.com", displayName: "ada@example.com" },
  pubKeyCredParams: [{ type: "public-key", alg: -7 }],
}

const chromeOnMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

// A stateful API: the password is "hunter22"; a saved passkey shows in the list.
const stubApi = (overrides: Record<string, Handler> = {}) => {
  const saved: { id: string; name: string; createdAt: string; lastUsedAt: null }[] = []
  const fetch = vi.fn(async (request: Request) => {
    const { pathname } = new URL(request.url)
    const override = overrides[`${request.method} ${pathname}`]
    if (override) return override(request)
    if (pathname === "/api/v1/users/me") return new Promise<Response>(() => {})
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    if (pathname === optionsPath) {
      const { currentPassword } = (await request.clone().json()) as { currentPassword: string }
      if (currentPassword === "throttled") return Response.json({ code: "too_many_attempts" }, { status: 429 })
      if (currentPassword !== "hunter22") return Response.json({ code: "incorrect_password" }, { status: 403 })
      return Response.json(options)
    }
    if (pathname === passkeysPath && request.method === "POST") {
      const { name } = (await request.clone().json()) as { name: string }
      const created = { id: "33333333-3333-4333-8333-333333333333", name, createdAt: new Date().toISOString(), lastUsedAt: null }
      saved.push(created)
      return Response.json(created, { status: 201 })
    }
    if (pathname === passkeysPath) return Response.json({ passkeys: saved, limit: 10 })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const callsTo = (fetch: ReturnType<typeof stubApi>, method: string, path: string) =>
  fetch.mock.calls.filter(([request]) => request.method === method && new URL(request.url).pathname === path)

const renderAtAddPage = () => {
  window.history.replaceState(null, "", "/account/passkeys/new")
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

const confirmPassword = (password: string) => {
  fireEvent.change(screen.getByLabelText("Current password"), { target: { value: password } })
  fireEvent.click(screen.getByRole("button", { name: "Continue" }))
}

const reachNameStep = async (password = "hunter22") => {
  confirmPassword(password)
  return screen.findByLabelText("Passkey name")
}

describe("AddPasskeyPage", () => {
  let credentials: ReturnType<typeof installFakeCredentials>
  beforeEach(() => {
    localStorage.setItem("harness.email", "ada@example.com")
    credentials = installFakeCredentials()
  })
  afterEach(() => {
    removeFakeCredentials()
    vi.restoreAllMocks()
  })

  test("asks for the current password first, with no brand header", () => {
    stubApi()
    renderAtAddPage()

    expect(screen.getByRole("heading", { level: 1, name: "Add a passkey" })).toBeInTheDocument()
    expect(screen.getByLabelText("Current password")).toBeInTheDocument()
    expect(document.querySelector(".app-card .brand-header")).toBeNull()
  })

  test("Back returns to Sign-in & security", async () => {
    stubApi()
    renderAtAddPage()

    fireEvent.click(screen.getByRole("link", { name: "Back" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
  })

  test("asks for the password when it is empty, without a request", async () => {
    const fetch = stubApi()
    renderAtAddPage()

    fireEvent.click(screen.getByRole("button", { name: "Continue" }))

    expect(await screen.findByText("Enter your password")).toBeInTheDocument()
    expect(callsTo(fetch, "POST", optionsPath)).toHaveLength(0)
  })

  test("a wrong current password shows the error and adds nothing", async () => {
    const fetch = stubApi()
    renderAtAddPage()

    confirmPassword("nope")

    expect(await screen.findByText("Incorrect password")).toBeInTheDocument()
    expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true")
    expect(screen.queryByLabelText("Passkey name")).not.toBeInTheDocument()
    expect(credentials.create).not.toHaveBeenCalled()
    expect(callsTo(fetch, "POST", passkeysPath)).toHaveLength(0)
  })

  test("the throttle shows its message in an alert", async () => {
    stubApi()
    renderAtAddPage()

    confirmPassword("throttled")

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
  })

  test("a full list shows the limit message in an alert", async () => {
    stubApi({ [`POST ${optionsPath}`]: () => Response.json({ code: "passkey_limit_reached" }, { status: 409 }) })
    renderAtAddPage()

    confirmPassword("hunter22")

    expect(await screen.findByRole("alert")).toHaveTextContent("You have reached the limit of 10 passkeys.")
  })

  test("a 401 sends the visitor to Log in", async () => {
    stubApi({ [`POST ${optionsPath}`]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAtAddPage()

    confirmPassword("hunter22")

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })

  test("the right password moves to the name step with the name prefilled from the browser and focused", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(chromeOnMac)
    stubApi()
    renderAtAddPage()

    const field = await reachNameStep()

    expect(field).toHaveValue("Chrome on macOS")
    expect(field).toHaveFocus()
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument()
    expect(credentials.create).not.toHaveBeenCalled()
  })

  test("saves the edited name with the browser's response, then shows the new passkey on Sign-in & security", async () => {
    const fetch = stubApi()
    renderAtAddPage()

    const field = await reachNameStep()
    fireEvent.change(field, { target: { value: "  Work laptop  " } })
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/account/security")
    expect(await screen.findByRole("list", { name: "Passkeys" })).toHaveTextContent("Work laptop")
    expect(screen.getByText("Passkey “Work laptop” added.")).toHaveAttribute("role", "status")
    expect(credentials.create).toHaveBeenCalledOnce()
    const body = await callsTo(fetch, "POST", passkeysPath)[0]?.[0].clone().json()
    expect(body).toEqual({ name: "Work laptop", response: fakeAttestationOnTheWire })
  })

  test("asks for a name when it is blank, without showing the prompt", async () => {
    stubApi()
    renderAtAddPage()

    const field = await reachNameStep()
    fireEvent.change(field, { target: { value: "   " } })
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByText("Enter a name for this passkey")).toBeInTheDocument()
    expect(credentials.create).not.toHaveBeenCalled()
  })

  test("refuses a name over 64 characters", async () => {
    stubApi()
    renderAtAddPage()

    const field = await reachNameStep()
    fireEvent.change(field, { target: { value: "a".repeat(65) } })
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByText("Name can be up to 64 characters")).toBeInTheDocument()
    expect(credentials.create).not.toHaveBeenCalled()
  })

  test("a cancelled prompt shows an alert, adds nothing and lets the User retry", async () => {
    const fetch = stubApi()
    credentials.cancelCreate()
    renderAtAddPage()

    await reachNameStep()
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("The passkey prompt was cancelled or failed. Try again.")
    expect(callsTo(fetch, "POST", passkeysPath)).toHaveLength(0)
    expect(screen.getByLabelText("Passkey name")).toBeInTheDocument()

    credentials.create.mockResolvedValue(fakeAttestation)
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Sign-in & security" })).toBeInTheDocument()
  })

  test("a rejected passkey goes back to the password step, and a retry fetches fresh options with no stale alert", async () => {
    const fetch = stubApi({ [`POST ${passkeysPath}`]: () => Response.json({ code: "passkey_rejected" }, { status: 400 }) })
    renderAtAddPage()

    await reachNameStep()
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("This passkey was not accepted. Try again.")
    expect(screen.queryByLabelText("Passkey name")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Current password")).toHaveValue("")
    expect(screen.getByLabelText("Current password")).toHaveFocus()

    await reachNameStep()
    expect(callsTo(fetch, "POST", optionsPath)).toHaveLength(2)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("an expired registration goes back to the password step with an alert and an empty password", async () => {
    stubApi({ [`POST ${passkeysPath}`]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    renderAtAddPage()

    await reachNameStep()
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("This took too long. Enter your password to start again.")
    expect(screen.getByLabelText("Current password")).toHaveValue("")
    expect(screen.getByLabelText("Current password")).toHaveFocus()
    expect(screen.queryByLabelText("Passkey name")).not.toBeInTheDocument()

    await reachNameStep()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test.each([
    ["a server error", () => Response.json({ code: "internal_error" }, { status: 500 })],
    [
      "a transport failure",
      () => {
        throw new TypeError("Failed to fetch")
      },
    ],
  ])("%s while saving goes back to the password step for fresh options", async (_label, failure) => {
    const fetch = stubApi({ [`POST ${passkeysPath}`]: failure })
    renderAtAddPage()

    await reachNameStep()
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    expect(await screen.findByRole("alert")).toBeInTheDocument()
    expect(screen.queryByLabelText("Passkey name")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Current password")).toHaveValue("")
    expect(screen.getByLabelText("Current password")).toHaveFocus()

    await reachNameStep()
    expect(callsTo(fetch, "POST", optionsPath)).toHaveLength(2)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("a failing retry after a restart shows exactly one alert", async () => {
    stubApi({ [`POST ${passkeysPath}`]: () => Response.json({ code: "passkey_rejected" }, { status: 400 }) })
    renderAtAddPage()

    await reachNameStep()
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("This passkey was not accepted. Try again.")

    confirmPassword("throttled")

    expect(await screen.findByText("Too many attempts, try again later")).toBeInTheDocument()
    expect(screen.getAllByRole("alert")).toHaveLength(1)
  })

  test("a 401 while saving sends the visitor to Log in", async () => {
    stubApi({ [`POST ${passkeysPath}`]: () => Response.json({ code: "session_expired" }, { status: 401 }) })
    renderAtAddPage()

    await reachNameStep()
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }))

    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument())
  })
})
