export const STRAVA_SCOPES = ["activity:read_all", "activity:write"] as const

// Strava's authorization page (D26). No `state`: the web adds its own before it navigates (D11), and the redirect comes
// back to the web Activities page (D28).
export const stravaAuthorizeUrl = ({ clientId, appBaseUrl }: { readonly clientId: string; readonly appBaseUrl: string }) => {
  const url = new URL("https://www.strava.com/oauth/authorize")
  url.searchParams.set("client_id", clientId)
  url.searchParams.set("redirect_uri", `${appBaseUrl}/activities`)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("approval_prompt", "auto")
  url.searchParams.set("scope", STRAVA_SCOPES.join(","))
  return url.toString()
}
