import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { type AppLink, type AuthLink, codeLinkChannelName, type CodeLinkMessage, readLink } from "./link"
import { sessionExpiredMessage } from "./messages"
import { openProfileEvents } from "./profile-events"
import { HttpError } from "./requests/errors"
import { notificationSettingsKey, notificationsKey } from "./requests/notifications"
import { stravaActivitiesKey, stravaKey } from "./requests/strava"
import { fetchCurrentUser, profileKey } from "./requests/users"
import { navigate, type Route } from "./router"
import { clearStoredEmail, readStoredEmail, saveStoredEmail } from "./session-storage"
import { forgetState } from "./strava-authorization"

// A sign-up or an unverified log in waiting for its code. In memory only: a refresh drops it (D26).
export interface PendingVerification {
  readonly email: string
  readonly verificationToken: string
}

// A password reset waiting for its code. In memory only: a refresh drops it (D12, D20).
export interface PendingReset {
  readonly email: string
  readonly resetToken: string
}

// A password accepted for a User with passkeys, waiting for the second factor. In memory only: a refresh drops it, and the token never reaches storage or the URL.
export interface PendingSecondFactor {
  readonly secondFactorToken: string
}

// An email change waiting for its code. In memory only: a refresh drops it (D18, D26).
export interface PendingEmailChange {
  readonly email: string
}

interface Session {
  readonly email: string | undefined
  readonly pending: PendingVerification | undefined
  readonly pendingEmailChange: PendingEmailChange | undefined
  readonly startEmailChange: (email: string) => void
  readonly clearEmailChange: () => void
  // The confirmed new email becomes the session email and closes the pending change (D14, D26).
  readonly confirmEmailChange: (email: string) => void
  // "Password changed" / "Email changed", announced by the signed-in page (D17).
  readonly status: string | undefined
  readonly announce: (message: string) => void
  readonly clearStatus: () => void
  // A 401 from a signed-in call drops the session; returns whether it did (D16).
  readonly dropIfUnauthenticated: (error: unknown) => boolean
  readonly pendingSecondFactor: PendingSecondFactor | undefined
  readonly startSecondFactor: (pending: PendingSecondFactor) => void
  readonly clearSecondFactor: () => void
  readonly pendingReset: PendingReset | undefined
  // The email typed on Log in, carried to "Reset your password" (D9, D20); empty when none.
  readonly resetEmail: string
  readonly prepareReset: (email: string) => void
  readonly startReset: (pending: PendingReset) => void
  readonly clearReset: () => void
  readonly startVerification: (pending: PendingVerification) => void
  readonly clearVerification: () => void
  // Shown on Log in after the session was dropped by the server.
  readonly notice: string | undefined
  // A code relayed from the email link by another tab, for the matching code page to apply (D8, D16, D23).
  readonly incomingCode: AuthLink | AppLink | undefined
  // The code page took the code: clears it and answers the tab that opened the link (D11, D23).
  readonly clearIncomingCode: () => void
  // Shows a notice where the current flow lands: on Log in when signed out, on the signed-in page when signed in.
  readonly showNotice: (message: string) => void
  readonly signIn: (email: string) => void
  readonly signOut: (notice?: string) => void
}

const SessionContext = createContext<Session | undefined>(undefined)

export const useSession = () => {
  const session = useContext(SessionContext)
  if (!session) throw new Error("useSession must be used inside SessionProvider")
  return session
}

// The signed-in page shows from the stored email at once; the server check runs in the background (D16).
// Where each kind of code is entered.
const codePageFor = (code: AuthLink | AppLink): Route =>
  code.kind === "verifyEmail" ? "/verify" : code.kind === "resetPassword" ? "/password-reset/confirm" : "/account/email/verify"

export const SessionProvider = ({ children }: { readonly children: ReactNode }) => {
  const [email, setEmail] = useState(readStoredEmail)
  const [notice, setNotice] = useState<string>()
  const [pending, setPending] = useState<PendingVerification>()
  const [pendingEmailChange, setPendingEmailChange] = useState<PendingEmailChange>()
  const [pendingReset, setPendingReset] = useState<PendingReset>()
  const [pendingSecondFactor, setPendingSecondFactor] = useState<PendingSecondFactor>()
  const [resetEmail, setResetEmail] = useState("")
  const [status, setStatus] = useState<string>()
  const [incomingCode, setIncomingCode] = useState<AuthLink | AppLink>()
  // The channel of the link waiting for a code page to take it; the ack goes out only then.
  const awaitingAck = useRef<BroadcastChannel>(undefined)
  const queryClient = useQueryClient()
  const [checkAtLaunch, setCheckAtLaunch] = useState(() => email !== undefined)

  // A launch check still in flight belongs to the previous session: drop it and its cached result.
  // The check is one-shot, so it never runs again once dropped (D16).
  const dropLaunchCheck = useCallback(() => {
    setCheckAtLaunch(false)
    void queryClient.cancelQueries({ queryKey: ["session"] })
    queryClient.removeQueries({ queryKey: ["session"] })
  }, [queryClient])

  // Nothing of the previous user stays in the cache, not even a request still in flight.
  const clearUserQueries = useCallback(() => {
    for (const queryKey of [profileKey, notificationsKey, notificationSettingsKey, stravaKey, stravaActivitiesKey]) {
      void queryClient.cancelQueries({ queryKey })
      queryClient.removeQueries({ queryKey })
    }
  }, [queryClient])

  const signIn = useCallback(
    (signedInEmail: string) => {
      dropLaunchCheck()
      clearUserQueries()
      forgetState()
      saveStoredEmail(signedInEmail)
      setNotice(undefined)
      setPending(undefined)
      setPendingReset(undefined)
      setPendingSecondFactor(undefined)
      setResetEmail("")
      setPendingEmailChange(undefined)
      setStatus(undefined)
      setEmail(signedInEmail)
    },
    [dropLaunchCheck, clearUserQueries],
  )

  const signOut = useCallback(
    (message?: string) => {
      dropLaunchCheck()
      clearUserQueries()
      forgetState()
      clearStoredEmail()
      setNotice(message)
      setPendingEmailChange(undefined)
      setStatus(undefined)
      setEmail(undefined)
    },
    [dropLaunchCheck, clearUserQueries],
  )

  const dropIfUnauthenticated = useCallback(
    (error: unknown) => {
      if (!(error instanceof HttpError) || error.status !== 401) return false
      signOut(error.code === "session_expired" ? sessionExpiredMessage : undefined)
      return true
    },
    [signOut],
  )

  // A code nobody took must not prefill a later flow.
  const dropIncomingCode = useCallback(() => {
    awaitingAck.current = undefined
    setIncomingCode(undefined)
  }, [])

  const startEmailChange = useCallback(
    (next: string) => {
      dropIncomingCode()
      setPendingEmailChange({ email: next })
    },
    [dropIncomingCode],
  )
  const clearEmailChange = useCallback(() => {
    dropIncomingCode()
    setPendingEmailChange(undefined)
  }, [dropIncomingCode])
  const confirmEmailChange = useCallback((confirmedEmail: string) => {
    saveStoredEmail(confirmedEmail)
    setEmail(confirmedEmail)
    setPendingEmailChange(undefined)
    setStatus("Email changed")
  }, [])
  const announce = useCallback((message: string) => setStatus(message), [])
  const clearStatus = useCallback(() => setStatus(undefined), [])

  const startVerification = useCallback(
    (next: PendingVerification) => {
      dropIncomingCode()
      setPending(next)
    },
    [dropIncomingCode],
  )
  const clearVerification = useCallback(() => {
    dropIncomingCode()
    setPending(undefined)
  }, [dropIncomingCode])

  const startSecondFactor = useCallback((next: PendingSecondFactor) => setPendingSecondFactor(next), [])
  const clearSecondFactor = useCallback(() => setPendingSecondFactor(undefined), [])

  const prepareReset = useCallback((next: string) => setResetEmail(next), [])
  const startReset = useCallback(
    (next: PendingReset) => {
      dropIncomingCode()
      setResetEmail(next.email)
      setPendingReset(next)
    },
    [dropIncomingCode],
  )
  const clearReset = useCallback(() => {
    dropIncomingCode()
    setPendingReset(undefined)
    setResetEmail("")
  }, [dropIncomingCode])

  const clearIncomingCode = useCallback(() => {
    const channel = awaitingAck.current
    awaitingAck.current = undefined
    setIncomingCode(undefined)
    const ack: CodeLinkMessage = { type: "ack" }
    channel?.postMessage(ack)
  }, [])
  const signedInNow = email !== undefined
  const showNotice = useCallback(
    (message: string) => {
      if (signedInNow) setStatus(message)
      else setNotice(message)
    },
    [signedInNow],
  )

  // A link opened in another tab arrives here. Only a tab holding a pending flow of the same kind takes it: it goes
  // to that flow's code page (D30 parity) and the ack leaves once the page has applied the code; any other tab stays
  // silent so the sender can fall back (D7, D11, D16). The token never travels.
  const verifying = pending !== undefined
  const resetting = pendingReset !== undefined
  const changingEmail = pendingEmailChange !== undefined
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return
    const channel = new BroadcastChannel(codeLinkChannelName)
    const matches = (code: AuthLink | AppLink) =>
      (code.kind === "verifyEmail" && verifying) || (code.kind === "resetPassword" && resetting) || (code.kind === "confirmEmail" && changingEmail)
    const onMessage = (event: MessageEvent) => {
      const data: unknown = event.data
      if (typeof data !== "object" || data === null || (data as { type?: unknown }).type !== "link") return
      const link = readLink((data as { link?: unknown }).link)
      if (!link || !matches(link.link)) return
      awaitingAck.current = channel
      setIncomingCode(link.link)
      const page = codePageFor(link.link)
      if (window.location.pathname !== page) navigate(page)
    }
    channel.addEventListener("message", onMessage)
    return () => {
      channel.removeEventListener("message", onMessage)
      if (awaitingAck.current === channel) awaitingAck.current = undefined
      channel.close()
    }
  }, [verifying, resetting, changingEmail])

  const check = useQuery({
    queryKey: ["session"],
    queryFn: fetchCurrentUser,
    enabled: checkAtLaunch,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  // Once the check has answered it is done: nothing refetches it.
  const settled = check.isSuccess || check.isError
  useEffect(() => {
    if (settled) setCheckAtLaunch(false)
  }, [settled])

  // A 401 drops the session (D14); a network or server error keeps the user signed in (D16).
  useEffect(() => {
    if (!(check.error instanceof HttpError) || check.error.status !== 401) return
    signOut(check.error.code === "session_expired" ? sessionExpiredMessage : undefined)
  }, [check.error, signOut])

  // One live stream while signed in: the profile is written straight to the cache, a notifications signal refetches the list (D22, D27).
  // Closed when the session ends. A browser without EventSource keeps today's reload on show.
  const signedIn = email !== undefined
  useEffect(() => {
    if (!signedIn || typeof EventSource === "undefined") return
    return openProfileEvents({
      onProfile: (profile) => queryClient.setQueryData(profileKey, profile),
      onNotifications: () => void queryClient.invalidateQueries({ queryKey: notificationsKey }),
    })
  }, [signedIn, queryClient])

  const session = useMemo(
    () => ({
      email,
      pending,
      pendingEmailChange,
      startEmailChange,
      clearEmailChange,
      confirmEmailChange,
      status,
      announce,
      clearStatus,
      dropIfUnauthenticated,
      pendingSecondFactor,
      startSecondFactor,
      clearSecondFactor,
      pendingReset,
      resetEmail,
      prepareReset,
      startReset,
      clearReset,
      startVerification,
      clearVerification,
      notice,
      incomingCode,
      clearIncomingCode,
      showNotice,
      signIn,
      signOut,
    }),
    [
      email,
      pending,
      pendingEmailChange,
      startEmailChange,
      clearEmailChange,
      confirmEmailChange,
      status,
      announce,
      clearStatus,
      dropIfUnauthenticated,
      pendingSecondFactor,
      startSecondFactor,
      clearSecondFactor,
      pendingReset,
      resetEmail,
      prepareReset,
      startReset,
      clearReset,
      startVerification,
      clearVerification,
      notice,
      incomingCode,
      clearIncomingCode,
      showNotice,
      signIn,
      signOut,
    ],
  )
  return <SessionContext value={session}>{children}</SessionContext>
}
