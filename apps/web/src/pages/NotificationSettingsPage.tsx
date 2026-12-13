import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { PageBar } from "../components/content/PageBar"
import { Switch } from "../components/control/Switch"
import { Placeholder } from "../components/feedback/Placeholder"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { apiErrorMessage } from "../services/messages"
import {
  type NotificationSettings,
  notificationSettingsKey,
  notificationSettingsQuery,
  saveNotificationSettings,
} from "../services/requests/notifications"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

type NotificationType = keyof NotificationSettings
type Channel = keyof NotificationSettings[NotificationType]

const rows = [
  { type: "newSignIn", title: "New sign-in", hint: "When someone signs in to your account." },
  { type: "deviceLoggedOut", title: "Device logged out", hint: "When a device is logged out from another one." },
] as const satisfies readonly { type: NotificationType; title: string; hint: string }[]

const channels = [
  { channel: "email", title: "Email" },
  { channel: "push", title: "Push" },
] as const satisfies readonly { channel: Channel; title: string }[]

export const NotificationSettingsPage = () => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const settings = useQuery(notificationSettingsQuery)
  const findQuery = () => queryClient.getQueryCache().find({ queryKey: notificationSettingsKey })

  // The switch moves at once; a failed save puts the matrix back as it was (D25, AC17).
  const save = useMutation({
    mutationFn: saveNotificationSettings,
    onMutate: async (next) => {
      // A refetch already in flight would bring the old matrix back over the new one.
      await queryClient.cancelQueries({ queryKey: notificationSettingsKey })
      const previous = queryClient.getQueryData<NotificationSettings>(notificationSettingsKey)
      // What the cache really holds now: setQueryData shares structure, so it is not `next` itself.
      const shown = queryClient.setQueryData(notificationSettingsKey, next)
      return { previous, shown, query: findQuery() }
    },
    // After a sign-out the entry is a new query (or gone): this save must not touch it.
    onSuccess: (saved, _next, context) => {
      if (findQuery() === context?.query) queryClient.setQueryData(notificationSettingsKey, saved)
    },
    onError: (error, _next, context) => {
      // Put the matrix back only if the cache still holds this save's own value.
      if (context && findQuery() === context.query && queryClient.getQueryData(notificationSettingsKey) === context.shown) {
        queryClient.setQueryData(notificationSettingsKey, context.previous)
      }
      dropIfUnauthenticated(error)
    },
    // Not returned: the save is over when the PUT is, it must not wait for the refetch.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationSettingsKey })
    },
  })

  useEffect(() => {
    if (settings.error) dropIfUnauthenticated(settings.error)
  }, [settings.error, dropIfUnauthenticated])

  const current = settings.data
  const flip = (type: NotificationType, channel: Channel, value: boolean) => {
    // One save at a time, so a failure can put back exactly what it changed.
    if (!current || save.isPending) return
    save.mutate({ ...current, [type]: { ...current[type], [channel]: value } })
  }

  const error = settings.error ?? save.error
  return (
    <section className="page">
      <PageBar title="Notifications" href="/settings" onBack={followLink("/settings")} />
      <p className="page-hint">Choose how you hear about activity on your account. Every notification always shows on your Notifications page.</p>
      {error ? <ErrorBanner>{apiErrorMessage(error, "notifications")}</ErrorBanner> : null}
      {settings.isPending ? (
        <div role="region" aria-label="Loading settings" aria-busy="true">
          <p className="sr-only" role="status">
            Loading settings
          </p>
          <table className="switch-matrix" aria-hidden="true">
            <tbody>
              {rows.map(({ type }) => (
                <tr key={type}>
                  <th scope="row">
                    <Placeholder shape="bar" className="switch-matrix-placeholder-title" />
                    <Placeholder shape="bar" className="switch-matrix-placeholder-hint" />
                  </th>
                  {channels.map(({ channel }) => (
                    <td key={channel}>
                      <Placeholder shape="tile" className="switch-matrix-placeholder-switch" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {current ? (
        <table className="switch-matrix">
          <thead>
            <tr>
              <th scope="col">Notification</th>
              {channels.map(({ channel, title }) => (
                <th key={channel} scope="col">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ type, title, hint }) => (
              <tr key={type}>
                <th scope="row">
                  <span className="switch-matrix-title">{title}</span>
                  <span className="switch-matrix-hint">{hint}</span>
                </th>
                {channels.map(({ channel, title: channelTitle }) => (
                  <td key={channel}>
                    <Switch
                      label={`${title} by ${channelTitle.toLowerCase()}`}
                      checked={current[type][channel]}
                      disabled={save.isPending}
                      onChange={(value) => flip(type, channel, value)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <div className="page-notes">
        <p>Push notifications are sent to the Harness app on your Android devices.</p>
        <p>Security emails (password changed, email changed, account deleted) are always sent.</p>
      </div>
    </section>
  )
}
