import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"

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
}

const fillAndSubmit = (email: string, password: string, confirmation: string) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } })
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: confirmation } })
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }))
}

// Lets any request the form wrongly sent reach the stub before the test counts calls.
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

const signUpPath = "/api/v1/auth/sign-up"

const signUpCalls = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === signUpPath)

describe("SignUpPage", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test("signs up and lands on Check your email with the address, signed in nowhere and nothing stored", async () => {
    const fetch = stubApi({
      [signUpPath]: () => Response.json({ verificationToken: "token-123", email: "ada@example.com" }, { status: 201 }),
    })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "correct horse")

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument()
    expect(screen.getByText("We sent a 6-digit code to")).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(window.location.pathname).toBe("/verify")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(localStorage).toHaveLength(0)
    expect(await signUpCalls(fetch)[0]?.[0].json()).toEqual({ email: "ada@example.com", password: "correct horse" })
  })

  test("shows Passwords do not match and sends no request when the passwords differ", async () => {
    const fetch = stubApi({ [signUpPath]: () => Response.json({ token: "secret", email: "ada@example.com" }, { status: 201 }) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "another horse")

    await flush()

    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match")
    expect(signUpCalls(fetch)).toHaveLength(0)
  })

  test("shows a field error for a malformed email and sends no request", async () => {
    const fetch = stubApi({ [signUpPath]: () => Response.json({ token: "secret", email: "ada@example.com" }, { status: 201 }) })
    renderAt("/signup")

    fillAndSubmit("not-an-email", "correct horse", "correct horse")
    await flush()

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address")
    expect(screen.getByLabelText("Email")).toBeInvalid()
    expect(signUpCalls(fetch)).toHaveLength(0)
  })

  test("shows a field error for a password under 8 characters", async () => {
    const fetch = stubApi({ [signUpPath]: () => Response.json({ token: "secret", email: "ada@example.com" }, { status: 201 }) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "short", "short")
    await flush()

    expect(screen.getByRole("alert")).toHaveTextContent("Password must be 8 to 128 characters")
    expect(signUpCalls(fetch)).toHaveLength(0)
  })

  test("shows a field error for a password over 128 characters", async () => {
    const fetch = stubApi({ [signUpPath]: () => Response.json({ token: "secret", email: "ada@example.com" }, { status: 201 }) })
    renderAt("/signup")
    const tooLong = "a".repeat(129)

    fillAndSubmit("ada@example.com", tooLong, tooLong)
    await flush()

    expect(screen.getByRole("alert")).toHaveTextContent("Password must be 8 to 128 characters")
    expect(signUpCalls(fetch)).toHaveLength(0)
  })

  test("shows the 8 to 128 characters hint under the password", () => {
    stubApi()
    renderAt("/signup")

    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("8 to 128 characters")
  })

  test("marks the invalid password and confirmation fields", async () => {
    stubApi()
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "short", "other")
    await flush()

    expect(screen.getByLabelText("Password")).toBeInvalid()
    expect(screen.getByLabelText("Confirm password")).toBeInvalid()
    expect(screen.getByLabelText("Email")).toBeValid()
  })

  test("shows the sign-up rule in the banner when the server answers invalid_input", async () => {
    stubApi({ [signUpPath]: () => Response.json({ code: "invalid_input" }, { status: 400 }) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a valid email address and a password of 8 to 128 characters",
    )
  })

  test("shows the footer link back to Log in", () => {
    stubApi()
    renderAt("/signup")

    expect(screen.getByText("Already have an account?")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login")
    expect(screen.getByRole("heading", { level: 1, name: "Sign up" })).toBeInTheDocument()
  })

  test("shows the taken-email message on a 409", async () => {
    stubApi({ [signUpPath]: () => Response.json({ code: "email_taken" }, { status: 409 }) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("An account already exists with this email")
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com")
  })

  test("shows Too many attempts on a 429", async () => {
    stubApi({ [signUpPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
  })

  test("shows Something went wrong when the network fails and keeps the input", async () => {
    stubApi({ [signUpPath]: () => Promise.reject(new TypeError("network down")) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "correct horse")

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong, try again later")
    expect(screen.getByLabelText("Password")).toHaveValue("correct horse")
  })

  test("disables the submit button and shows progress while sending", async () => {
    stubApi({ [signUpPath]: () => new Promise<Response>(() => {}) })
    renderAt("/signup")

    fillAndSubmit("ada@example.com", "correct horse", "correct horse")

    const button = await screen.findByRole("button", { name: "Sign up" })
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"))
    expect(button).toHaveAttribute("aria-busy", "true")
  })

  test("labels the fields for autofill", () => {
    stubApi()
    renderAt("/signup")

    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email")
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password")
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("autocomplete", "new-password")
  })

  test("masks both passwords and reveals each with its toggle", () => {
    stubApi()
    renderAt("/signup")
    const confirmation = screen.getByLabelText("Confirm password")
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password")
    expect(confirmation).toHaveAttribute("type", "password")

    fireEvent.click(screen.getByRole("button", { name: "Show confirm password" }))

    expect(confirmation).toHaveAttribute("type", "text")
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password")
  })

  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

  test("enables the button only when the email is valid, the password 8 to 128 long and the confirmation equal", () => {
    stubApi()
    renderAt("/signup")
    const button = screen.getByRole("button", { name: "Sign up" })
    expect(button).toHaveAttribute("aria-disabled", "true")

    fill("Email", "ada@example.com")
    fill("Password", "short")
    fill("Confirm password", "short")
    expect(button).toHaveAttribute("aria-disabled", "true")

    fill("Password", "correct horse")
    expect(button).toHaveAttribute("aria-disabled", "true")

    fill("Confirm password", "correct horse")
    expect(button).toHaveAttribute("aria-disabled", "false")

    fill("Email", "not-an-email")
    expect(button).toHaveAttribute("aria-disabled", "true")
  })

  test("shows the existing message of an edited invalid field when it loses focus", () => {
    stubApi()
    renderAt("/signup")

    fill("Email", "not-an-email")
    fireEvent.blur(screen.getByLabelText("Email"))
    fill("Password", "short")
    fireEvent.blur(screen.getByLabelText("Password"))

    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Enter a valid email address",
      "Password must be 8 to 128 characters",
    ])
    expect(screen.getByLabelText("Email")).toBeInvalid()
  })

  test("shows no error for untouched fields when another field loses focus", () => {
    stubApi()
    renderAt("/signup")

    fill("Email", "not-an-email")
    fireEvent.blur(screen.getByLabelText("Email"))
    fireEvent.blur(screen.getByLabelText("Password"))
    fireEvent.blur(screen.getByLabelText("Confirm password"))

    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(screen.getByLabelText("Password")).toBeValid()
    expect(screen.getByLabelText("Confirm password")).toBeValid()
  })

  test("clears a shown error while typing once valid and does not add one while typing", () => {
    stubApi()
    renderAt("/signup")
    fill("Email", "not-an-email")
    fireEvent.blur(screen.getByLabelText("Email"))
    expect(screen.getByRole("alert")).toBeInTheDocument()

    fill("Email", "ada@example.com")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    fill("Email", "ada@")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("refreshes the confirmation mismatch when the edited password loses focus", () => {
    stubApi()
    renderAt("/signup")
    fill("Password", "correct horse")
    fill("Confirm password", "correct horse")
    fireEvent.blur(screen.getByLabelText("Confirm password"))
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    fill("Password", "another horse")
    fireEvent.blur(screen.getByLabelText("Password"))

    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match")
    expect(screen.getByLabelText("Confirm password")).toBeInvalid()
  })

  test("does not show a confirmation error on password blur when the confirmation was never edited", () => {
    stubApi()
    renderAt("/signup")

    fill("Password", "correct horse")
    fireEvent.blur(screen.getByLabelText("Password"))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("enables the button on change events alone, as autofill does", () => {
    stubApi()
    renderAt("/signup")

    fill("Email", "ada@example.com")
    fill("Password", "correct horse")
    fill("Confirm password", "correct horse")

    expect(screen.getByRole("button", { name: "Sign up" })).toHaveAttribute("aria-disabled", "false")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("shows every invalid field's error and sends nothing when submitting an empty form", async () => {
    const fetch = stubApi()
    renderAt("/signup")
    const button = screen.getByRole("button", { name: "Sign up" })

    button.focus()
    expect(button).toHaveFocus()
    fireEvent.submit(button.closest("form") as HTMLFormElement)
    await flush()

    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Enter a valid email address",
      "Password must be 8 to 128 characters",
    ])
    expect(signUpCalls(fetch)).toHaveLength(0)
  })

  test("removes the confirmation mismatch when the password is changed to match and loses focus", () => {
    stubApi()
    renderAt("/signup")
    fill("Password", "correct horse")
    fill("Confirm password", "another horse")
    fireEvent.blur(screen.getByLabelText("Confirm password"))
    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match")

    fill("Password", "another horse")
    fireEvent.blur(screen.getByLabelText("Password"))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Confirm password")).toBeValid()
  })

  test("clears the previous server banner when an invalid form is submitted", async () => {
    stubApi({ [signUpPath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    renderAt("/signup")
    fillAndSubmit("ada@example.com", "correct horse", "correct horse")
    expect(await screen.findByText("Too many attempts, try again later")).toBeInTheDocument()

    fill("Email", "not-an-email")
    fireEvent.submit(screen.getByRole("button", { name: "Sign up" }).closest("form") as HTMLFormElement)
    await flush()

    expect(screen.queryByText("Too many attempts, try again later")).not.toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address")
  })
})
