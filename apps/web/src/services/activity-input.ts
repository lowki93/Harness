import type { components } from "@harness/web-client"

export type CreateActivityRequest = components["schemas"]["CreateStravaActivityRequest"]

export const sports = ["Run", "Ride", "Swim", "Walk", "Hike", "Workout", "WeightTraining", "Yoga"] as const satisfies readonly CreateActivityRequest["sportType"][]

export type ActivityError = "name" | "sport" | "start" | "startFuture" | "duration" | "distance" | "distanceNegative"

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

export const validateName = (name: string): ActivityError | undefined => (name.trim() === "" ? "name" : undefined)

export const validateSport = (sport: string): ActivityError | undefined => (sports.some((known) => known === sport) ? undefined : "sport")

// A `datetime-local` value is the wall clock of the User: it reads as local time.
const localDate = (value: string) => {
  const match = localPattern.exec(value)
  if (!match) return undefined
  const [, year, month, day, hour, minute, second] = match
  return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second ?? 0))
}

export const validateStart = (start: string, now: Date): ActivityError | undefined => {
  const date = localDate(start)
  if (!date || Number.isNaN(date.getTime())) return "start"
  return date.getTime() > now.getTime() ? "startFuture" : undefined
}

export const defaultStart = (now: Date) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`

// The start with the User's own UTC offset, never toISOString(): the API reads the wall-clock part as Strava's local start.
export const toOffsetIso = (start: string) => {
  const date = localDate(start)
  if (!date) throw new Error("Invalid start")
  const offset = -date.getTimezoneOffset()
  const sign = offset < 0 ? "-" : "+"
  const minutes = Math.abs(offset)
  const wall = start.length === 16 ? `${start}:00` : start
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

export const validateActivity = (fields: ActivityFields, now: Date): Partial<Record<keyof ActivityFields, ActivityError>> => {
  const errors: Partial<Record<keyof ActivityFields, ActivityError>> = {}
  const name = validateName(fields.name)
  const sport = validateSport(fields.sport)
  const start = validateStart(fields.start, now)
  const duration = validateDuration(fields.duration)
  const distance = validateDistance(fields.distance)
  if (name) errors.name = name
  if (sport) errors.sport = sport
  if (start) errors.start = start
  if (duration) errors.duration = duration
  if (distance) errors.distance = distance
  return errors
}

// What the API takes: call it only once the fields validate.
export const normalizeActivity = (fields: ActivityFields): CreateActivityRequest => {
  const description = fields.description.trim()
  return {
    name: fields.name.trim(),
    sportType: fields.sport as CreateActivityRequest["sportType"],
    startDate: toOffsetIso(fields.start),
    elapsedTime: parseDuration(fields.duration) ?? 0,
    ...(fields.distance.trim() === "" ? {} : { distance: kmToMeters(fields.distance) }),
    ...(description === "" ? {} : { description }),
  }
}
