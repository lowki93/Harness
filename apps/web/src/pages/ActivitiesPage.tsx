import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { ConfirmDialog } from "../components/content/ConfirmDialog"
import { MoreMenu } from "../components/content/MoreMenu"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { Placeholder } from "../components/feedback/Placeholder"
import { apiErrorMessage, stravaCancelledMessage } from "../services/messages"
import { connectStrava, disconnectStrava, stravaKey, stravaQuery } from "../services/requests/strava"
import { navigate } from "../services/router"
import { useSession } from "../services/session"
import { beginAuthorization, checkReturn, hasReturn } from "../services/strava-authorization"

export const ActivitiesPage = () => {
  const { email, dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const [settling, setSettling] = useState(() => hasReturn(window.location.search))
  const status = useQuery({ ...stravaQuery, enabled: !settling })
  const [cancelled, setCancelled] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const handledReturn = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)

  const refreshStatus = () => queryClient.invalidateQueries({ queryKey: stravaKey })

  const connect = useMutation({
    mutationFn: connectStrava,
    onSuccess: refreshStatus,
    onError: dropIfUnauthenticated,
    // The first read of the status waits for the return to settle, so it never races the post.
    onSettled: () => setSettling(false),
  })
  const disconnect = useMutation({
    mutationFn: disconnectStrava,
    onSuccess: refreshStatus,
    onError: dropIfUnauthenticated,
    onSettled: () => setConfirming(false),
  })
  const { mutate: postConnection } = connect

  // Coming back from Strava (D16, D26): check the state, post the code, then strip the query. Once per page visit.
  useEffect(() => {
    if (handledReturn.current) return
    handledReturn.current = true
    const result = checkReturn(window.location.search, email ?? "")
    if (result.kind === "none") return
    navigate("/activities", { replace: true })
    if (result.kind === "cancelled") {
      setCancelled(true)
      setSettling(false)
    } else postConnection({ code: result.code, scope: result.scope })
  }, [postConnection, email])

  useEffect(() => {
    if (status.error) dropIfUnauthenticated(status.error)
  }, [status.error, dropIfUnauthenticated])

  const startConnect = (authorizeUrl: string) => {
    setCancelled(false)
    connect.reset()
    window.location.assign(beginAuthorization(authorizeUrl, email ?? ""))
  }

  const data = status.data
  // The More actions button is gone once disconnected, so focus moves to the page heading.
  const justDisconnected = disconnect.isSuccess && data?.status === "disconnected"
  useEffect(() => {
    if (justDisconnected) headingRef.current?.focus()
  }, [justDisconnected])
  const failure = status.error ?? connect.error ?? disconnect.error
  const loading = status.isPending || connect.isPending
  return (
    <section className="page">
      <div className="page-title-row">
        <h1 className="page-title" tabIndex={-1} ref={headingRef}>Activities</h1>
        {data?.status === "connected" && !loading ? (
          <MoreMenu items={[{ label: "Disconnect", destructive: true, onSelect: () => setConfirming(true) }]} />
        ) : null}
      </div>
      {cancelled ? <ErrorBanner>{stravaCancelledMessage}</ErrorBanner> : null}
      {failure ? <ErrorBanner>{apiErrorMessage(failure, "strava")}</ErrorBanner> : null}
      {loading ? (
        <div aria-busy="true">
          <p className="sr-only" role="status">
            {connect.isPending ? "Connecting to Strava" : "Loading Strava"}
          </p>
          <Placeholder shape="tile" className="strava-placeholder" />
        </div>
      ) : null}
      {!loading && data?.status === "unavailable" ? <p className="strava-card strava-card-centered">Strava is not available.</p> : null}
      {!loading && data?.status === "disconnected" ? (
        <div className="strava-card">
          <h2 className="strava-card-title">Connect your Strava account</h2>
          <p className="strava-card-text">See your recent Strava activities here and add manual ones.</p>
          <button type="button" className="strava-connect" onClick={() => startConnect(data.authorizeUrl)}>
            <img src="/strava/connect-with-strava.svg" alt="Connect with Strava" />
          </button>
        </div>
      ) : null}
      {!loading && data?.status === "connected" ? <p className="page-footnote strava-connected">Connected to Strava</p> : null}
      {confirming ? (
        <ConfirmDialog
          title="Disconnect Strava?"
          description="Harness will stop showing your Strava activities and ask Strava to revoke access. Your activities on Strava are not deleted."
          cancelLabel="Cancel"
          confirmLabel="Disconnect"
          loading={disconnect.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            disconnect.reset()
            disconnect.mutate()
          }}
        />
      ) : null}
    </section>
  )
}
