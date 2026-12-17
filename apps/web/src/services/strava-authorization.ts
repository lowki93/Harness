// The OAuth state check (D16, D26): a random value kept in sessionStorage before leaving for Strava, checked on return.
const stateKey = "harness.strava-state"

export type StravaReturn =
  | { readonly kind: "none" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "granted"; readonly code: string; readonly scope: string }

const readState = () => {
  try {
    return sessionStorage.getItem(stateKey)
  } catch {
    return null
  }
}

const forgetState = () => {
  try {
    sessionStorage.removeItem(stateKey)
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

// Saves a fresh random state and returns the authorize URL carrying it.
export const beginAuthorization = (authorizeUrl: string) => {
  const state = crypto.randomUUID()
  try {
    sessionStorage.setItem(stateKey, state)
  } catch {
    // Without storage the return cannot be checked and is treated as cancelled.
  }
  return `${authorizeUrl}&state=${encodeURIComponent(state)}`
}

// Whether the query is a return from Strava: it carries a state, a code or an error.
export const hasReturn = (search: string) => {
  const params = new URLSearchParams(search)
  return params.has("state") || params.has("code") || params.has("error")
}

// Reads what Strava sent back. The stored state is single-use. Anything that is not a verified grant is a cancel: nothing is posted.
export const checkReturn = (search: string): StravaReturn => {
  if (!hasReturn(search)) return { kind: "none" }
  const params = new URLSearchParams(search)
  const expected = readState()
  forgetState()
  const state = params.get("state")
  const code = params.get("code")
  const scope = params.get("scope")
  if (params.has("error") || expected === null || state !== expected || !code || !scope) return { kind: "cancelled" }
  return { kind: "granted", code, scope }
}
