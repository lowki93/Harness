export type ProfileError = "usernameLength" | "usernameCharacters" | "fullNameLength"

export interface ProfileFields {
  readonly username: string
  readonly fullName: string
}

export interface ProfileRequest {
  readonly username: string | null
  readonly fullName: string | null
}

const usernameMin = 3
const usernameMax = 20
const fullNameMax = 50
const usernamePattern = /^[a-z0-9_-]+$/

const codePoints = (value: string) => Array.from(value)

// Blank is valid: it clears the field (D8, D9).
export const validateUsername = (raw: string): ProfileError | undefined => {
  const username = raw.trim().toLowerCase()
  if (username === "") return undefined
  const length = codePoints(username).length
  if (length < usernameMin || length > usernameMax) return "usernameLength"
  return usernamePattern.test(username) ? undefined : "usernameCharacters"
}

export const validateFullName = (raw: string): ProfileError | undefined =>
  codePoints(raw.trim()).length > fullNameMax ? "fullNameLength" : undefined

// What the server stores: lowercased username, trimmed full name, blank as null.
export const normalizeProfile = ({ username, fullName }: ProfileFields): ProfileRequest => ({
  username: username.trim().toLowerCase() || null,
  fullName: fullName.trim() || null,
})

interface InitialsSource {
  readonly fullName: string | null | undefined
  readonly username: string | null | undefined
  readonly email: string
}

const firstLetter = (word: string) => codePoints(word)[0]?.toUpperCase() ?? ""

// Full name (first two words), else the username, else the email (D9).
export const initials = ({ fullName, username, email }: InitialsSource) => {
  const words = (fullName ?? "").split(/\s+/).filter(Boolean)
  if (words.length > 0) return words.slice(0, 2).map(firstLetter).join("")
  return firstLetter(username || email)
}
