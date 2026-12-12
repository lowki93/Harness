import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test } from "vitest"
import { SessionProvider, useSession } from "../../src/services/session"
import { installFakeBroadcastChannel, sendLink } from "../support/fake-broadcast-channel"

type Session = ReturnType<typeof useSession>

// No code page is mounted here: the probe only exposes the session, so a relayed code stays unconsumed.
const mountSession = () => {
  const ref: { current: Session | undefined } = { current: undefined }
  const Probe = () => {
    ref.current = useSession()
    return null
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </QueryClientProvider>,
  )
  return () => ref.current as Session
}

const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

describe("SessionProvider code relay", () => {
  beforeEach(() => {
    localStorage.clear()
    window.history.replaceState(null, "", "/login")
    installFakeBroadcastChannel()
  })

  test("a new flow does not get a code left unconsumed by an earlier one", async () => {
    const session = mountSession()
    act(() => session().startVerification({ email: "ada@example.com", verificationToken: "t1" }))
    sendLink({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
    await waitFor(() => expect(session().incomingCode).toBeDefined())

    act(() => session().startVerification({ email: "ada@example.com", verificationToken: "t2" }))

    expect(session().incomingCode).toBeUndefined()
  })

  test("does not ack while no code page took the code", async () => {
    const session = mountSession()
    act(() => session().startVerification({ email: "ada@example.com", verificationToken: "t1" }))

    const replies = sendLink({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
    await flush()

    expect(replies).toEqual([])
  })
})
