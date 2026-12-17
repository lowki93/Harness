// The OAuth state check (D16, D26): a random value kept in sessionStorage before leaving for Strava, checked on return.
const stateKey = "harness.strava-state"

export type StravaReturn =
  | { readonly kind: "none" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "granted"; readonly code: string; readonly scope: string }

interface PendingState {
  readonly state: string
  readonly email: string
}

const readState = (): PendingState | null => {
  try {
    const raw = sessionStorage.getItem(stateKey)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    if (typeof value !== "object" || value === null || !("state" in value) || !("email" in value)) return null
    return typeof value.state === "string" && typeof value.email === "string" ? { state: value.state, email: value.email } : null
  } catch {
    return null
  }
}

// Also called on sign-out and sign-in, so a pending state never outlives the user who started it.
export const forgetState = () => {
  try {
    sessionStorage.removeItem(stateKey)
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

// Saves a fresh random state, bound to the user who starts the flow, and returns the authorize URL carrying it.
export const beginAuthorization = (authorizeUrl: string, email: string) => {
  const state = crypto.randomUUID()
  try {
    sessionStorage.setItem(stateKey, JSON.stringify({ state, email }))
  } catch {
    // Without storage the return cannot be checked and is treated as cancelled.
  }
  const url = new URL(authorizeUrl)
  url.searchParams.set("state", state)
  return url.toString()
}

// Whether the query is a return from Strava: it carries a state, a code or an error.
export const hasReturn = (search: string) => {
  const params = new URLSearchParams(search)
  return params.has("state") || params.has("code") || params.has("error")
}

// Reads what Strava sent back. The stored state is single-use. Anything that is not a verified grant for this user is a cancel: nothing is posted.
export const checkReturn = (search: string, email: string): StravaReturn => {
  if (!hasReturn(search)) return { kind: "none" }
  const params = new URLSearchParams(search)
  const expected = readState()
  forgetState()
  const state = params.get("state")
  const code = params.get("code")
  const scope = params.get("scope")
  if (params.has("error") || expected === null || state !== expected.state || expected.email !== email || !code || !scope) return { kind: "cancelled" }
  return { kind: "granted", code, scope }
}
