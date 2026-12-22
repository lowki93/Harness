import type { MouseEvent } from "react"
import { useSyncExternalStore } from "react"

export type Route =
  | "/login"
  | "/signup"
  | "/verify"
  | "/password-reset"
  | "/password-reset/confirm"
  | "/second-factor"
  | "/second-factor/mobile"
  | "/activities"
  | "/activities/new"
  | "/notifications"
  | "/settings"
  | "/settings/notifications"
  | "/account/password"
  | "/account/email"
  | "/account/delete"
  | "/account/devices"
  | "/account/profile"
  | "/account/security"
  | "/account/security/passkeys"
  | "/account/security/passkeys/new"
  | "/account/email/verify"
  | "/code-link/verify"
  | "/code-link/reset"
  | "/code-link/email-change"

// Hand-rolled pathname routing (D19, D37). Signed in: "/activities", "/activities/new", "/notifications" (the landing page and the fallback for any other path), "/settings", "/settings/notifications", "/account/password", "/account/email", "/account/delete", "/account/devices", "/account/profile", "/account/security", "/account/security/passkeys" and "/account/security/passkeys/new", plus
// "/account/email/verify" while an email change is pending in memory (D18, D26); signed out: "/login" and
// "/signup" and "/password-reset", plus "/verify" while a verification is pending and "/password-reset/confirm"
// while a reset is pending in memory (D16, D20, D26, D30), and "/second-factor" while a second factor is pending in memory.
// "/second-factor/mobile" is always allowed: the apps open it signed in or not (D26).
export const resolveRoute = (
  pathname: string,
  signedIn: boolean,
  verifying: boolean,
  changingEmail: boolean,
  resetting = false,
  secondFactor = false,
): Route => {
  if (pathname === "/second-factor/mobile") return pathname
  // The email link is always allowed: its page relays the code or shows the fallback (D23).
  if (pathname === "/code-link/verify" || pathname === "/code-link/reset" || pathname === "/code-link/email-change") return pathname
  if (signedIn) {
    if (pathname === "/account/password" || pathname === "/account/email" || pathname === "/account/delete" || pathname === "/account/devices" || pathname === "/account/profile" || pathname === "/account/security" || pathname === "/account/security/passkeys" || pathname === "/account/security/passkeys/new") return pathname
    if (pathname === "/activities" || pathname === "/activities/new" || pathname === "/notifications" || pathname === "/settings" || pathname === "/settings/notifications") return pathname
    return pathname === "/account/email/verify" && changingEmail ? "/account/email/verify" : "/notifications"
  }
  if (pathname === "/verify" && verifying) return "/verify"
  if (pathname === "/password-reset") return "/password-reset"
  if (pathname === "/second-factor" && secondFactor) return "/second-factor"
  if (pathname === "/password-reset/confirm" && resetting) return "/password-reset/confirm"
  return pathname === "/signup" ? "/signup" : "/login"
}

const navigationEvent = "harness:navigate"

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange)
  window.addEventListener(navigationEvent, onChange)
  return () => {
    window.removeEventListener("popstate", onChange)
    window.removeEventListener(navigationEvent, onChange)
  }
}

export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname)

export const navigate = (path: Route, options: { readonly replace?: boolean; readonly state?: unknown } = {}) => {
  if (options.replace) window.history.replaceState(options.state ?? null, "", path)
  else window.history.pushState(options.state ?? null, "", path)
  window.dispatchEvent(new Event(navigationEvent))
}

// Click handler for an <a href>: navigates in-app, leaves modified clicks to the browser.
export const followLink = (path: Route) => (event: MouseEvent<HTMLAnchorElement>) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(path)
}
