import type { CreateStravaActivityRequest } from "./requests/strava"

export const sports = ["Run", "Ride", "Swim", "Walk", "Hike", "Workout", "WeightTraining", "Yoga"] as const satisfies readonly CreateStravaActivityRequest["sportType"][]

export type Sport = (typeof sports)[number]

export type ActivityError = "name" | "nameLength" | "sport" | "start" | "startFuture" | "duration" | "distance" | "distanceNegative" | "descriptionLength"

const nameMax = 255
const descriptionMax = 2000

// "WeightTraining" reads "Weight Training"; a sport the form does not offer shows as Strava names it.
export const sportLabel = (sportType: string) => sportType.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")

export interface ActivityFields {
  readonly name: string
  readonly sport: string
  readonly start: string
  readonly duration: string
  readonly distance: string
  readonly description: string
}

const durationPattern = /^(\d+):([0-5]\d):([0-5]\d)$/
const distancePattern = /^-?\d+(?:\.\d+)?$/
const localPattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

const pad = (value: number) => String(value).padStart(2, "0")

export const validateName = (name: string): ActivityError | undefined => {
  const trimmed = name.trim()
  if (trimmed === "") return "name"
  return trimmed.length > nameMax ? "nameLength" : undefined
}

export const validateDescription = (description: string): ActivityError | undefined => (description.trim().length > descriptionMax ? "descriptionLength" : undefined)

const isSport = (value: string): value is Sport => sports.some((known) => known === value)

export const validateSport = (sport: string): ActivityError | undefined => (isSport(sport) ? undefined : "sport")

// A `datetime-local` value is the wall clock of the User: it reads as local time.
const localDate = (value: string) => {
  const match = localPattern.exec(value)
  if (!match) return undefined
  const [, year, month, day, hour, minute, second] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second ?? 0))
  // The constructor rolls 31 February over to March: a date the calendar does not have is not a start.
  const same = date.getFullYear() === Number(year) && date.getMonth() === Number(month) - 1 && date.getDate() === Number(day)
  return same && date.getHours() === Number(hour) ? date : undefined
}

export const validateStart = (start: string, now: Date): ActivityError | undefined => {
  const date = localDate(start)
  if (!date) return "start"
  return date.getTime() > now.getTime() ? "startFuture" : undefined
}

export const defaultStart = (now: Date) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`

// The start with the User's own UTC offset, never toISOString(): the API reads the wall-clock part as Strava's local start.
export const toOffsetIso = (date: Date) => {
  const offset = -date.getTimezoneOffset()
  const sign = offset < 0 ? "-" : "+"
  const minutes = Math.abs(offset)
  const wall = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return `${wall}${sign}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

export const parseDuration = (text: string): number | undefined => {
  const match = durationPattern.exec(text.trim())
  if (!match) return undefined
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

export const formatDuration = (seconds: number) => {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 3600)}:${pad(Math.floor((whole % 3600) / 60))}:${pad(whole % 60)}`
}

export const validateDuration = (text: string): ActivityError | undefined => {
  const seconds = parseDuration(text)
  return seconds === undefined || seconds <= 0 ? "duration" : undefined
}

const kilometers = (text: string) => {
  const normalized = text.trim().replace(",", ".")
  return distancePattern.test(normalized) ? Number(normalized) : undefined
}

// Blank is valid: the distance is optional.
export const validateDistance = (text: string): ActivityError | undefined => {
  if (text.trim() === "") return undefined
  const km = kilometers(text)
  if (km === undefined) return "distance"
  return km < 0 ? "distanceNegative" : undefined
}

export const kmToMeters = (text: string) => Math.round((kilometers(text) ?? 0) * 1000)

export const formatDistance = (meters: number) => `${(meters / 1000).toFixed(2)} km`

// One rule per field: the form checks a field on blur with it, and the whole form on Save.
export const fieldRules: Record<keyof ActivityFields, (fields: ActivityFields, now: Date) => ActivityError | undefined> = {
  name: ({ name }) => validateName(name),
  sport: ({ sport }) => validateSport(sport),
  start: ({ start }, now) => validateStart(start, now),
  duration: ({ duration }) => validateDuration(duration),
  distance: ({ distance }) => validateDistance(distance),
  description: ({ description }) => validateDescription(description),
}

export type FieldErrors = Partial<Record<keyof ActivityFields, ActivityError>>

export type ParsedActivity = { readonly request: CreateStravaActivityRequest } | { readonly errors: FieldErrors }

const fieldNames = ["name", "sport", "start", "duration", "distance", "description"] as const satisfies readonly (keyof ActivityFields)[]

// Parses the fields into what the API takes, or into the error of each invalid field.
export const parseActivity = (fields: ActivityFields, now: Date): ParsedActivity => {
  const errors: FieldErrors = {}
  for (const field of fieldNames) {
    const error = fieldRules[field](fields, now)
    if (error) errors[field] = error
  }
  const start = localDate(fields.start)
  const elapsedTime = parseDuration(fields.duration)
  if (Object.keys(errors).length > 0 || !start || !elapsedTime || !isSport(fields.sport)) return { errors }
  const description = fields.description.trim()
  return {
    request: {
      name: fields.name.trim(),
      sportType: fields.sport,
      startDate: toOffsetIso(start),
      elapsedTime,
      ...(fields.distance.trim() === "" ? {} : { distance: kmToMeters(fields.distance) }),
      ...(description === "" ? {} : { description }),
    },
  }
}
