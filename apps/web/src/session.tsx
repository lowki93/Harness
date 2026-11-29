import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { sessionExpiredMessage } from "./messages"
import { HttpError } from "./requests/errors"
import { fetchCurrentUser } from "./requests/users"
import { clearStoredEmail, readStoredEmail, saveStoredEmail } from "./session-storage"

interface Session {
  readonly email: string | undefined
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
      saveStoredEmail(signedInEmail)
      setNotice(undefined)
      setEmail(signedInEmail)
    },
    [dropLaunchCheck],
  )

  const signOut = useCallback(
    (message?: string) => {
      dropLaunchCheck()
      clearStoredEmail()
      setNotice(message)
      setEmail(undefined)
    },
    [dropLaunchCheck],
  )

  const check = useQuery({
    queryKey: ["session"],
    queryFn: fetchCurrentUser,
    enabled: checkAtLaunch && email !== undefined,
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

  const session = useMemo(() => ({ email, notice, signIn, signOut }), [email, notice, signIn, signOut])
  return <SessionContext value={session}>{children}</SessionContext>
}
