import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { ConfirmDialog } from "../components/content/ConfirmDialog"
import { ActivityRow } from "../components/content/ActivityRow"
import { ActivityRowPlaceholder } from "../components/content/ActivityRowPlaceholder"
import { MoreMenu } from "../components/content/MoreMenu"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { Placeholder } from "../components/feedback/Placeholder"
import { apiErrorMessage, stravaCancelledMessage, stravaEndedMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { connectStrava, disconnectStrava, stravaActivitiesQuery, stravaKey, stravaQuery } from "../services/requests/strava"
import { navigate } from "../services/router"
import { useSession } from "../services/session"
import { beginAuthorization, checkReturn, hasReturn } from "../services/strava-authorization"

export const ActivitiesPage = () => {
  const { email, dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const [settling, setSettling] = useState(() => hasReturn(window.location.search))
  const status = useQuery({ ...stravaQuery, enabled: !settling })
  const [cancelled, setCancelled] = useState(false)
  // The API forgot the connection (AC17): back to not connected, still signed in. The form hands it over in the history state.
  const [ended, setEnded] = useState(() => (window.history.state as { ended?: boolean } | null)?.ended === true)
  const [confirming, setConfirming] = useState(false)
  const handledReturn = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)

  // One-shot: a reload does not show the ended message again.
  useEffect(() => {
    if (window.history.state !== null) window.history.replaceState(null, "", window.location.pathname)
  }, [])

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
    setEnded(false)
    connect.reset()
    window.location.assign(beginAuthorization(authorizeUrl, email ?? ""))
  }

  const data = status.data
  const list = useQuery({ ...stravaActivitiesQuery, enabled: data?.status === "connected" && !ended && !connect.isPending })
  const listEnded = list.error instanceof HttpError && (list.error.code === "strava_connection_ended" || list.error.code === "strava_not_connected")
  useEffect(() => {
    if (list.error) dropIfUnauthenticated(list.error)
  }, [list.error, dropIfUnauthenticated])
  useEffect(() => {
    if (!listEnded) return
    setEnded(true)
    void queryClient.invalidateQueries({ queryKey: stravaKey })
  }, [listEnded, queryClient])
  // The More actions button is gone once disconnected, so focus moves to the page heading.
  const justDisconnected = disconnect.isSuccess && data?.status === "disconnected"
  useEffect(() => {
    if (justDisconnected) headingRef.current?.focus()
  }, [justDisconnected])
  const failure = status.error ?? connect.error ?? disconnect.error
  // After the connection ended the status is read again; until it says so the page waits.
  const loading = status.isPending || connect.isPending || (ended && data?.status === "connected" && status.isFetching)
  const connected = data?.status === "connected" && !loading && !ended
  const listFailure = list.error && !listEnded && !(list.error instanceof HttpError && list.error.status === 401) ? list.error : undefined
  return (
    <section className="page">
      <div className="page-title-row">
        <h1 className="page-title" tabIndex={-1} ref={headingRef}>Activities</h1>
        {connected ? (
          <>
            <Button className="add-activity" onClick={() => navigate("/activities/new")}>
              Add activity
            </Button>
            <MoreMenu items={[{ label: "Disconnect", destructive: true, onSelect: () => setConfirming(true) }]} />
          </>
        ) : null}
      </div>
      {cancelled ? <ErrorBanner>{stravaCancelledMessage}</ErrorBanner> : null}
      {ended && data?.status === "disconnected" ? <ErrorBanner>{stravaEndedMessage}</ErrorBanner> : null}
      {failure ? (
        <ErrorBanner
          action={
            status.error ? (
              <Button variant="secondary" className="error-banner-action" loading={status.isFetching} onClick={() => void status.refetch()}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {apiErrorMessage(failure, "strava")}
        </ErrorBanner>
      ) : null}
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
      {connected ? (
        <>
          <p className="page-footnote strava-connected">Connected to Strava</p>
          {listFailure ? (
            <ErrorBanner
              action={
                <Button variant="secondary" className="error-banner-action" loading={list.isFetching} onClick={() => void list.refetch()}>
                  Retry
                </Button>
              }
            >
              {apiErrorMessage(listFailure, "strava")}
            </ErrorBanner>
          ) : null}
          {list.isPending && list.fetchStatus !== "idle" ? (
            <div aria-busy="true">
              <p className="sr-only" role="status">
                Loading activities
              </p>
              <ul className="activity-list" aria-hidden="true">
                {[0, 1, 2, 3].map((index) => (
                  <ActivityRowPlaceholder key={index} />
                ))}
              </ul>
            </div>
          ) : null}
          {list.data && list.data.activities.length > 0 ? (
            <ul className="activity-list" role="list">
              {list.data.activities.map((activity) => (
                <ActivityRow key={activity.id} activity={activity} />
              ))}
            </ul>
          ) : null}
          {list.data && list.data.activities.length === 0 ? (
            <div className="empty-state">
              <p className="empty-state-title">No activities yet</p>
              <p className="empty-state-hint">Your recent Strava activities show up here. Add one to get started.</p>
            </div>
          ) : null}
          <img className="powered-by-strava" alt="Powered by Strava" src="/strava/powered-by-strava.svg" />
        </>
      ) : null}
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
