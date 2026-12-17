export const STRAVA_SCOPES = ["activity:read_all", "activity:write"] as const

// Strava's authorization page (D26). No `state`: the web adds its own before it navigates (D11), and the redirect comes
// back to the web Activities page (D28).
// The mobile apps use Strava's mobile endpoint and return to the app scheme, `harness://{APP_BASE_URL hostname}/strava` (D24).
export type StravaClientKind = "mobile"

export const stravaAuthorizeUrl = ({
  clientId,
  appBaseUrl,
  client,
}: {
  readonly clientId: string
  readonly appBaseUrl: string
  readonly client?: StravaClientKind | undefined
}) => {
  const url = new URL(client === "mobile" ? "https://www.strava.com/oauth/mobile/authorize" : "https://www.strava.com/oauth/authorize")
  url.searchParams.set("client_id", clientId)
  url.searchParams.set("redirect_uri", client === "mobile" ? `harness://${new URL(appBaseUrl).hostname}/strava` : `${appBaseUrl}/activities`)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("approval_prompt", "auto")
  url.searchParams.set("scope", STRAVA_SCOPES.join(","))
  return url.toString()
}
