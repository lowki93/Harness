import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useId, useRef, useState } from "react"
import { ConfirmDialog } from "../components/content/ConfirmDialog"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { apiErrorMessage } from "../services/messages"
import { fetchSessions, logOutOtherSessions, logOutSession } from "../services/requests/sessions"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

const sessionsKey = ["sessions"] as const

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

// Day precision: the server writes the last use at most once a day.
const sameDay = (first: Date, second: Date) => first.toDateString() === second.toDateString()

const lastActive = (iso: string) => {
  const date = new Date(iso)
  return sameDay(date, new Date()) ? "Active today" : `Last active ${dayFormat.format(date)}`
}

interface DeviceRowProps {
  readonly label: string | null
  readonly signedInAt: string
  readonly lastActiveAt: string
  readonly current: boolean
  readonly busy: boolean
  readonly onLogOut: () => void
}

const DeviceRow = ({ label, signedInAt, lastActiveAt, current, busy, onLogOut }: DeviceRowProps) => {
  const nameId = useId()
  const name = label ?? "Unknown device"
  return (
    <li className="device">
      <div className="device-info">
        <p className="device-name">
          <span id={nameId}>{name}</span>
          {current ? <span className="device-badge">This device</span> : null}
        </p>
        <p className="device-meta">{`Signed in ${dayFormat.format(new Date(signedInAt))} · ${lastActive(lastActiveAt)}`}</p>
      </div>
      {current ? null : (
        <Button variant="secondary" loading={busy} aria-describedby={nameId} onClick={onLogOut}>
          Log out
        </Button>
      )}
    </li>
  )
}

export const DevicesPage = () => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  // Not kept once the page is left, so another user never sees this list.
  const list = useQuery({ queryKey: sessionsKey, queryFn: fetchSessions, gcTime: 0 })
  const [confirming, setConfirming] = useState(false)
  // The live region is always mounted and filled after mount, so screen readers announce the change.
  const [result, setResult] = useState<string>()
  const statusRef = useRef<HTMLParagraphElement>(null)

  // The control that was focused is gone after a log out: focus the status, a stable target that also reads the result.
  useEffect(() => {
    if (result) statusRef.current?.focus()
  }, [result])

  const refetch = () => queryClient.invalidateQueries({ queryKey: sessionsKey })
  const logOutOne = useMutation({ mutationFn: logOutSession, onError: dropIfUnauthenticated })
  const logOutOthers = useMutation({
    mutationFn: logOutOtherSessions,
    onSuccess: () => {
      setConfirming(false)
      setResult("Logged out of all other devices.")
      return refetch()
    },
    onError: (error) => {
      setConfirming(false)
      dropIfUnauthenticated(error)
    },
  })

  useEffect(() => {
    if (list.error) dropIfUnauthenticated(list.error)
  }, [list.error, dropIfUnauthenticated])

  const error = list.error ?? logOutOne.error ?? logOutOthers.error
  const sessions = list.data ?? []
  const hasOthers = sessions.some((session) => !session.current)

  const confirm = () => {
    setResult(undefined)
    logOutOthers.mutate()
  }

  return (
    <section className="page">
      <a className="back-link" href="/" onClick={followLink("/")}>
        <span aria-hidden="true">‹ </span>Back
      </a>
      <h1 className="page-title">Devices</h1>
      <p className="page-hint">Where you're logged in. Log out any device you don't recognise.</p>
      {error ? <ErrorBanner>{apiErrorMessage(error, "devices")}</ErrorBanner> : null}
      {list.isPending ? <p className="page-hint">Loading devices</p> : null}
      {list.data ? (
        <ul className="device-list" role="list" aria-label="Devices">
          {sessions.map((session) => (
            <DeviceRow
              key={session.id}
              {...session}
              busy={logOutOne.isPending && logOutOne.variables === session.id}
              onLogOut={() => {
                setResult(undefined)
                logOutOne.mutate(session.id, {
                  onSuccess: () => {
                    setResult(`Logged out ${session.label ?? "Unknown device"}.`)
                    return refetch()
                  },
                })
              }}
            />
          ))}
        </ul>
      ) : null}
      <p ref={statusRef} className="account-status" role="status" tabIndex={-1}>
        {result}
      </p>
      {hasOthers ? (
        <Button variant="danger" onClick={() => setConfirming(true)}>
          Log out of all other devices
        </Button>
      ) : null}
      {confirming ? (
        <ConfirmDialog
          title="Log out of all other devices?"
          description="You'll stay logged in on this device. The others will need to log in again."
          cancelLabel="Cancel"
          confirmLabel="Log out"
          loading={logOutOthers.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={confirm}
        />
      ) : null}
    </section>
  )
}
