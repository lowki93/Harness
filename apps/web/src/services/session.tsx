import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { sessionExpiredMessage } from "./messages"
import { openProfileEvents } from "./profile-events"
import { HttpError } from "./requests/errors"
import { fetchCurrentUser, profileKey } from "./requests/users"
import { clearStoredEmail, readStoredEmail, saveStoredEmail } from "./session-storage"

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
export const SessionProvider = ({ children }: { readonly children: ReactNode }) => {
  const [email, setEmail] = useState(readStoredEmail)
  const [notice, setNotice] = useState<string>()
  const [pending, setPending] = useState<PendingVerification>()
  const [pendingEmailChange, setPendingEmailChange] = useState<PendingEmailChange>()
  const [pendingReset, setPendingReset] = useState<PendingReset>()
  const [resetEmail, setResetEmail] = useState("")
  const [status, setStatus] = useState<string>()
  const queryClient = useQueryClient()
  const [checkAtLaunch, setCheckAtLaunch] = useState(() => email !== undefined)

  // A launch check still in flight belongs to the previous session: drop it and its cached result.
  // The check is one-shot, so it never runs again once dropped (D16).
  const dropLaunchCheck = useCallback(() => {
    setCheckAtLaunch(false)
    void queryClient.cancelQueries({ queryKey: ["session"] })
    queryClient.removeQueries({ queryKey: ["session"] })
  }, [queryClient])

  const signIn = useCallback(
    (signedInEmail: string) => {
      dropLaunchCheck()
      queryClient.removeQueries({ queryKey: profileKey })
      saveStoredEmail(signedInEmail)
      setNotice(undefined)
      setPending(undefined)
      setPendingReset(undefined)
      setResetEmail("")
      setPendingEmailChange(undefined)
      setStatus(undefined)
      setEmail(signedInEmail)
    },
    [dropLaunchCheck, queryClient],
  )

  const signOut = useCallback(
    (message?: string) => {
      dropLaunchCheck()
      queryClient.removeQueries({ queryKey: profileKey })
      clearStoredEmail()
      setNotice(message)
      setPendingEmailChange(undefined)
      setStatus(undefined)
      setEmail(undefined)
    },
    [dropLaunchCheck, queryClient],
  )

  const dropIfUnauthenticated = useCallback(
    (error: unknown) => {
      if (!(error instanceof HttpError) || error.status !== 401) return false
      signOut(error.code === "session_expired" ? sessionExpiredMessage : undefined)
      return true
    },
    [signOut],
  )

  const startEmailChange = useCallback((next: string) => setPendingEmailChange({ email: next }), [])
  const clearEmailChange = useCallback(() => setPendingEmailChange(undefined), [])
  const confirmEmailChange = useCallback((confirmedEmail: string) => {
    saveStoredEmail(confirmedEmail)
    setEmail(confirmedEmail)
    setPendingEmailChange(undefined)
    setStatus("Email changed")
  }, [])
  const announce = useCallback((message: string) => setStatus(message), [])
  const clearStatus = useCallback(() => setStatus(undefined), [])

  const startVerification = useCallback((next: PendingVerification) => setPending(next), [])
  const clearVerification = useCallback(() => setPending(undefined), [])

  const prepareReset = useCallback((next: string) => setResetEmail(next), [])
  const startReset = useCallback((next: PendingReset) => {
    setResetEmail(next.email)
    setPendingReset(next)
  }, [])
  const clearReset = useCallback(() => {
    setPendingReset(undefined)
    setResetEmail("")
  }, [])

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

  // One live stream while signed in: each event is the profile, written straight to the cache (D22, D27).
  // Closed when the session ends. A browser without EventSource keeps today's reload on show.
  const signedIn = email !== undefined
  useEffect(() => {
    if (!signedIn || typeof EventSource === "undefined") return
    return openProfileEvents({ onProfile: (profile) => queryClient.setQueryData(profileKey, profile) })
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
      pendingReset,
      resetEmail,
      prepareReset,
      startReset,
      clearReset,
      startVerification,
      clearVerification,
      notice,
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
      pendingReset,
      resetEmail,
      prepareReset,
      startReset,
      clearReset,
      startVerification,
      clearVerification,
      notice,
      signIn,
      signOut,
    ],
  )
  return <SessionContext value={session}>{children}</SessionContext>
}
