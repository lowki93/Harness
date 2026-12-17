export const HealthTag = "Health"
export const AuthTag = "Auth"
export const AccountTag = "Account"
export const NotificationsTag = "Notifications"
export const StravaTag = "Strava"

// Order and descriptions of the groups shown in the API docs.
export const openApiTags: { name: string; description: string }[] = [
  { name: HealthTag, description: "Liveness and database reachability" },
  { name: AuthTag, description: "Sign up, log in and log out, email verification and password reset" },
  { name: AccountTag, description: "The signed-in user: profile, password, email and account deletion" },
  { name: NotificationsTag, description: "The signed-in user's notifications: list, mark read, settings and the Android push registration" },
  { name: StravaTag, description: "The signed-in user's Strava connection and activities" },
]
