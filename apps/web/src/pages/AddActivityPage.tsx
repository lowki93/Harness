import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useEffect, useState } from "react"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { SelectField } from "../components/field/SelectField"
import { TextAreaField } from "../components/field/TextAreaField"
import { TextField } from "../components/field/TextField"
import {
  type ActivityError,
  type ActivityFields,
  defaultStart,
  fieldRules,
  type FieldErrors,
  parseActivity,
  sportLabel,
  sports,
} from "../services/activity-input"
import { activityInputMessage, apiErrorMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { createStravaActivity, stravaActivitiesKey, stravaActivitiesQuery, stravaQuery } from "../services/requests/strava"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

type Field = keyof ActivityFields

const sportOptions = sports.map((sport) => ({ value: sport, label: sportLabel(sport) }))

export const AddActivityPage = () => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const [values, setValues] = useState<ActivityFields>(() => ({
    name: "",
    sport: "",
    start: defaultStart(new Date()),
    duration: "",
    distance: "",
    description: "",
  }))
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  // Holds the list's cache entry through the hop back to it, so the new activity is there when the list mounts.
  useQuery({ ...stravaActivitiesQuery, enabled: false })

  // Add activity belongs to the connected state (D14): any other status goes back to Activities.
  const strava = useQuery(stravaQuery)
  const notConnected = strava.data !== undefined && strava.data.status !== "connected"
  useEffect(() => {
    if (notConnected) navigate("/activities", { replace: true })
  }, [notConnected])
  useEffect(() => {
    if (strava.error) dropIfUnauthenticated(strava.error)
  }, [strava.error, dropIfUnauthenticated])

  // The callbacks are given per call, not to useMutation: TanStack drops them once this page is gone, so a create
  // that resolves after a sign-out never touches the next User's list or session (AC23).
  const mutation = useMutation({ mutationFn: createStravaActivity })

  const parsed = parseActivity(values, new Date())
  const incomplete = "errors" in parsed

  const change = (field: Field, value: string) => {
    const updated = { ...values, [field]: value }
    setValues(updated)
    setEdited((previous) => new Set(previous).add(field))
    if (!fieldRules[field](updated, new Date())) setShown((previous) => ({ ...previous, [field]: undefined }))
    // Editing while a save is in flight must not drop it: its callbacks belong to this mutation.
    if (!mutation.isPending) mutation.reset()
  }

  const blur = (field: Field) => {
    if (!edited.has(field)) return
    setShown((previous) => ({ ...previous, [field]: fieldRules[field](values, new Date()) }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    // One invalid field saves nothing (AC13): every invalid field shows its own error.
    if ("errors" in parsed) {
      setEdited(new Set<Field>(["name", "sport", "start", "duration", "distance", "description"]))
      setShown(parsed.errors)
      return
    }
    mutation.mutate(parsed.request, {
      onSuccess: (activity) => {
        // The list the User came from shows the new activity at once; without one, the list loads fresh.
        queryClient.setQueryData(stravaActivitiesKey, (current: { activities: (typeof activity)[] } | undefined) =>
          current ? { activities: [activity, ...current.activities] } : undefined,
        )
        navigate("/activities")
      },
      onError: (error) => {
        if (dropIfUnauthenticated(error)) return
        // The connection is gone: Activities shows the not-connected state with the ended message (AC17).
        if (error instanceof HttpError && (error.code === "strava_connection_ended" || error.code === "strava_not_connected")) {
          navigate("/activities", { state: { ended: true } })
        }
      },
    })
  }

  const errorOf = (field: Field) => {
    const error = shown[field]
    return error ? activityInputMessage(error) : undefined
  }

  return (
    <section className="page">
      <PageBar title="Add activity" href="/activities" onBack={followLink("/activities")} />
      <form className="page-form" onSubmit={submit} noValidate>
        {mutation.isError ? <ErrorBanner>{apiErrorMessage(mutation.error, "strava")}</ErrorBanner> : null}
        <TextField
          id="activity-name"
          label="Name"
          type="text"
          autoComplete="off"
          value={values.name}
          onChange={(value) => change("name", value)}
          onBlur={() => blur("name")}
          error={errorOf("name")}
        />
        <SelectField
          id="activity-sport"
          label="Sport"
          prompt="Choose a sport"
          options={sportOptions}
          value={values.sport}
          onChange={(value) => change("sport", value)}
          onBlur={() => blur("sport")}
          error={errorOf("sport")}
        />
        <TextField
          id="activity-start"
          label="Start date and time"
          type="datetime-local"
          autoComplete="off"
          value={values.start}
          onChange={(value) => change("start", value)}
          onBlur={() => blur("start")}
          error={errorOf("start")}
        />
        <TextField
          id="activity-duration"
          label="Duration"
          type="text"
          autoComplete="off"
          placeholder="h:mm:ss"
          value={values.duration}
          onChange={(value) => change("duration", value)}
          onBlur={() => blur("duration")}
          hint="Hours:minutes:seconds, for example 0:45:00"
          error={errorOf("duration")}
        />
        <TextField
          id="activity-distance"
          label="Distance (km, optional)"
          type="text"
          autoComplete="off"
          placeholder="0.0"
          value={values.distance}
          onChange={(value) => change("distance", value)}
          onBlur={() => blur("distance")}
          error={errorOf("distance")}
        />
        <TextAreaField
          id="activity-description"
          label="Description (optional)"
          value={values.description}
          onChange={(value) => change("description", value)}
          onBlur={() => blur("description")}
          error={errorOf("description")}
        />
        <Button type="submit" loading={mutation.isPending} incomplete={incomplete}>
          Save
        </Button>
      </form>
    </section>
  )
}
