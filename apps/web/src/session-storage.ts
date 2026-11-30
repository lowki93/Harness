// Only the email is kept in the browser (D31): the session token lives in the HttpOnly cookie.
// Storage can be blocked or full (private mode, policy), so every access is guarded and the app falls back to signed out.
const emailKey = "harness.email"

export const readStoredEmail = () => {
  try {
    return localStorage.getItem(emailKey) || undefined
  } catch {
    return undefined
  }
}

export const saveStoredEmail = (email: string) => {
  try {
    localStorage.setItem(emailKey, email)
  } catch {
    // Not persisted: the user is asked to log in again next time.
  }
}

export const clearStoredEmail = () => {
  try {
    localStorage.removeItem(emailKey)
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
