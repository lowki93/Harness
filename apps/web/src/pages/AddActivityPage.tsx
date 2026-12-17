import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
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
  normalizeActivity,
  sports,
  validateActivity,
  validateDistance,
  validateDuration,
  validateName,
  validateSport,
  validateStart,
} from "../services/activity-input"
import { activityInputMessage, apiErrorMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { createStravaActivity, stravaActivitiesKey, stravaActivitiesQuery, stravaKey } from "../services/requests/strava"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

type Field = keyof ActivityFields
type FieldErrors = Partial<Record<Field, ActivityError>>

const sportOptions = sports.map((sport) => ({ value: sport, label: sport }))

const validators: Record<Exclude<Field, "description">, (fields: ActivityFields) => ActivityError | undefined> = {
  name: ({ name }) => validateName(name),
  sport: ({ sport }) => validateSport(sport),
  start: ({ start }) => validateStart(start, new Date()),
  duration: ({ duration }) => validateDuration(duration),
  distance: ({ distance }) => validateDistance(distance),
}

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

  const mutation = useMutation({
    mutationFn: createStravaActivity,
    onSuccess: (activity) => {
      // The list the User came from shows the new activity at once; without one, the list loads fresh.
      queryClient.setQueryData(stravaActivitiesKey, (current: { activities: (typeof activity)[] } | undefined) =>
        current ? { activities: [activity, ...current.activities] } : undefined,
      )
      navigate("/activities")
    },
    onError: (error) => {
      if (dropIfUnauthenticated(error)) return
      if (error instanceof HttpError && error.code === "strava_connection_ended") void queryClient.invalidateQueries({ queryKey: stravaKey })
    },
  })

  const found = validateActivity(values, new Date())
  const incomplete = Object.keys(found).length > 0

  const change = (field: Field, value: string) => {
    const updated = { ...values, [field]: value }
    setValues(updated)
    setEdited((previous) => new Set(previous).add(field))
    if (field !== "description" && !validators[field](updated)) setShown((previous) => ({ ...previous, [field]: undefined }))
    mutation.reset()
  }

  const blur = (field: Field) => {
    if (!edited.has(field) || field === "description") return
    setShown((previous) => ({ ...previous, [field]: validators[field](values) }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    // One invalid field saves nothing (AC13): every invalid field shows its own error.
    if (incomplete) {
      setEdited(new Set<Field>(["name", "sport", "start", "duration", "distance"]))
      setShown(found)
      return
    }
    mutation.mutate(normalizeActivity(values))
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
        />
        <Button type="submit" loading={mutation.isPending} incomplete={incomplete}>
          Save
        </Button>
      </form>
    </section>
  )
}
