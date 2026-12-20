import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { missingMobileTokenMessage, mobileSecondFactorExpiredMessage } from "../services/messages"
import { appHandoffUrl, authenticateForHandoff, passkeyFailureMessage, redirectToApp } from "../services/passkey-authentication"
import { HttpError } from "../services/requests/errors"

// The app passes its step token in the URL fragment, which never reaches a server or a log; the query string is not read (D26).
const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? ""

const failureMessage = (error: unknown) =>
  error instanceof HttpError && error.code === "code_expired" ? mobileSecondFactorExpiredMessage : passkeyFailureMessage(error)

// Runs the passkey for a mobile app, then hands the browser back to it with a one-time code (D26). The prompt starts from a tap:
// browsers want a user gesture for it.
export const MobileSecondFactorPage = () => {
  // Read once, before the fragment is cleared below: the token stays out of browser history.
  const [token] = useState(readToken)
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname)
  }, [])
  const handoff = useMutation({
    mutationFn: async () => {
      const { handoffCode } = await authenticateForHandoff(token)
      redirectToApp(appHandoffUrl(handoffCode))
    },
  })

  return (
    <section className="page">
      <h1 className="page-title">Confirm it's you</h1>
      {token === "" ? (
        <ErrorBanner>{missingMobileTokenMessage}</ErrorBanner>
      ) : (
        <div className="page-form">
          <p className="page-lead">Use your passkey, then you'll go back to the app.</p>
          {handoff.isError ? <ErrorBanner>{failureMessage(handoff.error)}</ErrorBanner> : null}
          <Button loading={handoff.isPending} onClick={() => handoff.mutate()}>
            Use your passkey
          </Button>
          <p className="sr-only" role="status">
            {handoff.isSuccess ? "Opening the app" : ""}
          </p>
        </div>
      )}
    </section>
  )
}
