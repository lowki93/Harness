import type { MouseEvent } from "react"
import { useSyncExternalStore } from "react"

export type Route = "/login" | "/signup" | "/verify" | "/"

// Hand-rolled pathname routing (D19). Signed in: only "/" exists; signed out: "/login" and "/signup",
// plus "/verify" while a verification is pending in memory (D16, D26, D30).
export const resolveRoute = (pathname: string, signedIn: boolean, verifying: boolean): Route => {
  if (signedIn) return "/"
  if (pathname === "/verify" && verifying) return "/verify"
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

export const navigate = (path: Route, options: { readonly replace?: boolean } = {}) => {
  if (options.replace) window.history.replaceState(null, "", path)
  else window.history.pushState(null, "", path)
  window.dispatchEvent(new Event(navigationEvent))
}

// Click handler for an <a href>: navigates in-app, leaves modified clicks to the browser.
export const followLink = (path: Route) => (event: MouseEvent<HTMLAnchorElement>) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(path)
}
