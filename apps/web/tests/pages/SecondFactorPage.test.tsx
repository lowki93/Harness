import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { App } from "../../src/App"
import { fakeAssertionOnTheWire, installFakeCredentials, removeFakeCredentials } from "../support/fake-credentials"

type Handler = (request: Request) => Response | Promise<Response>

const logInPath = "/api/v1/auth/log-in"
const optionsPath = "/api/v1/auth/second-factor/passkey/options"
const passkeyPath = "/api/v1/auth/second-factor/passkey"
const sendCodePath = "/api/v1/auth/second-factor/email-code"
const verifyCodePath = "/api/v1/auth/second-factor/email-code/verify"

const session = () => Response.json({ token: "secret", email: "ada@example.com" })

const stubApi = (handlers: Record<string, Handler> = {}) => {
  const fetch = vi.fn(async (request: Request) => {
    const pathname = new URL(request.url).pathname
    const handler = handlers[pathname]
    if (handler) return handler(request)
    if (pathname === logInPath) return Response.json({ secondFactorToken: "step-token" }, { status: 202 })
    if (pathname === optionsPath) return Response.json({ challenge: "abc", allowCredentials: [] })
    if (pathname === "/api/health") return Response.json({ status: "ok" })
    return new Response("not stubbed", { status: 500 })
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const callsTo = (fetch: ReturnType<typeof stubApi>, path: string) => fetch.mock.calls.filter(([request]) => new URL(request.url).pathname === path)

const renderAt = (path: string) => {
  window.history.replaceState(null, "", path)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App />
    </QueryClientProvider>,
  )
}

// Goes through the real Log in page so the pending step is in memory, like a visitor would arrive.
const reachSecondFactor = async () => {
  renderAt("/login")
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } })
  fireEvent.click(screen.getByRole("button", { name: "Log in" }))
  await screen.findByRole("heading", { name: "Confirm it's you" })
}

const usePasskey = () => fireEvent.click(screen.getByRole("button", { name: "Use your passkey" }))
const askForCode = () => fireEvent.click(screen.getByRole("button", { name: "Send me a code by email" }))

describe("SecondFactorPage", () => {
  let credentials: ReturnType<typeof installFakeCredentials>

  beforeEach(() => {
    localStorage.clear()
    credentials = installFakeCredentials()
  })
  afterEach(removeFakeCredentials)

  test("offers the passkey and the email code after the password (AC5)", async () => {
    stubApi()

    await reachSecondFactor()

    expect(window.location.pathname).toBe("/second-factor")
    expect(screen.getByRole("button", { name: "Use your passkey" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "Send me a code by email" })).toBeEnabled()
    expect(localStorage).toHaveLength(0)
  })

  test("sends a visitor with no pending second factor to Log in", () => {
    stubApi()

    renderAt("/second-factor")

    expect(screen.getByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
  })

  test("signs in with the passkey and lands on Notifications (AC6)", async () => {
    const fetch = stubApi({ [passkeyPath]: () => session() })
    await reachSecondFactor()

    usePasskey()

    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/notifications")
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
    expect(await callsTo(fetch, optionsPath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token" })
    expect(await callsTo(fetch, passkeyPath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token", response: fakeAssertionOnTheWire })
    expect(credentials.get).toHaveBeenCalledOnce()
  })

  test("keeps the step with an error and both options when the prompt is cancelled (AC8)", async () => {
    const fetch = stubApi({ [passkeyPath]: () => session() })
    credentials.cancel()
    await reachSecondFactor()

    usePasskey()

    expect(await screen.findByRole("alert")).toHaveTextContent("The passkey prompt was cancelled or failed. Try again, or ask for a code by email.")
    expect(window.location.pathname).toBe("/second-factor")
    expect(screen.getByRole("button", { name: "Use your passkey" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "Send me a code by email" })).toBeEnabled()
    expect(callsTo(fetch, passkeyPath)).toHaveLength(0)
  })

  test("signs in on retry after a cancelled prompt (AC8)", async () => {
    stubApi({ [passkeyPath]: () => session() })
    credentials.cancel()
    await reachSecondFactor()
    usePasskey()
    await screen.findByRole("alert")
    credentials.get.mockResolvedValue((await import("../support/fake-credentials")).fakeAssertion)

    usePasskey()

    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
  })

  test("keeps the step when the server rejects the passkey (AC8)", async () => {
    stubApi({ [passkeyPath]: () => Response.json({ code: "passkey_rejected" }, { status: 400 }) })
    await reachSecondFactor()

    usePasskey()

    expect(await screen.findByRole("alert")).toHaveTextContent("This passkey was not accepted. Try again.")
    expect(window.location.pathname).toBe("/second-factor")
    expect(screen.getByRole("button", { name: "Use your passkey" })).toBeEnabled()
  })

  test("goes back to Log in with a message when the step has expired (AC9)", async () => {
    stubApi({ [optionsPath]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    await reachSecondFactor()

    usePasskey()

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(window.location.pathname).toBe("/login")
    expect(screen.getByRole("alert")).toHaveTextContent("Your sign-in timed out. Log in again.")
  })

  test("asks for the emailed code, then signs in with it (AC7)", async () => {
    const fetch = stubApi({ [sendCodePath]: () => new Response(null, { status: 204 }), [verifyCodePath]: () => session() })
    await reachSecondFactor()

    askForCode()
    const code = await screen.findByLabelText("Verification code")
    expect(await callsTo(fetch, sendCodePath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token" })
    fireEvent.change(code, { target: { value: "482971" } })
    fireEvent.click(screen.getByRole("button", { name: "Verify" }))

    expect(await screen.findByRole("heading", { level: 1, name: "Notifications" })).toBeInTheDocument()
    expect(await callsTo(fetch, verifyCodePath)[0]?.[0].json()).toEqual({ secondFactorToken: "step-token", code: "482971" })
    expect(localStorage.getItem("harness.email")).toBe("ada@example.com")
  })

  test("shows Incorrect code under the boxes and stays on the step", async () => {
    stubApi({ [sendCodePath]: () => new Response(null, { status: 204 }), [verifyCodePath]: () => Response.json({ code: "incorrect_code" }, { status: 400 }) })
    await reachSecondFactor()
    askForCode()
    fireEvent.change(await screen.findByLabelText("Verification code"), { target: { value: "000000" } })
    fireEvent.click(screen.getByRole("button", { name: "Verify" }))

    await waitFor(() => expect(screen.getByLabelText("Verification code")).toHaveAccessibleDescription("Incorrect code"))
    expect(window.location.pathname).toBe("/second-factor")
  })

  test("goes back to Log in when the 5th wrong code ends the step (AC10)", async () => {
    stubApi({ [sendCodePath]: () => new Response(null, { status: 204 }), [verifyCodePath]: () => Response.json({ code: "code_expired" }, { status: 400 }) })
    await reachSecondFactor()
    askForCode()
    fireEvent.change(await screen.findByLabelText("Verification code"), { target: { value: "000000" } })
    fireEvent.click(screen.getByRole("button", { name: "Verify" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Your sign-in timed out. Log in again.")
  })

  test("lets the User go back to the passkey after asking for a code, and back to Log in", async () => {
    stubApi({ [sendCodePath]: () => new Response(null, { status: 204 }) })
    await reachSecondFactor()
    askForCode()
    await screen.findByLabelText("Verification code")

    expect(screen.getByRole("button", { name: "Use your passkey" })).toBeEnabled()
    fireEvent.click(screen.getByRole("link", { name: "Back to log in" }))

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument()
  })

  test("shows a throttled email request in the banner", async () => {
    stubApi({ [sendCodePath]: () => Response.json({ code: "too_many_attempts" }, { status: 429 }) })
    await reachSecondFactor()

    askForCode()

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts, try again later")
    expect(window.location.pathname).toBe("/second-factor")
  })
})
