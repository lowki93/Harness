import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { ApiStatus } from "./components/feedback/ApiStatus"
import { BrandHeader } from "./components/brand/BrandHeader"
import { TopNavigation } from "./components/content/TopNavigation"
import { ActivitiesPage } from "./pages/ActivitiesPage"
import { AddActivityPage } from "./pages/AddActivityPage"
import { ChangeEmailPage } from "./pages/ChangeEmailPage"
import { AddPasskeyPage } from "./pages/AddPasskeyPage"
import { ConfirmEmailChangePage } from "./pages/ConfirmEmailChangePage"
import { ChangePasswordPage } from "./pages/ChangePasswordPage"
import { CodeLinkPage } from "./pages/CodeLinkPage"
import { CheckEmailPage } from "./pages/CheckEmailPage"
import { DevicesPage } from "./pages/DevicesPage"
import { DeleteUserPage } from "./pages/DeleteUserPage"
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage"
import { LogInPage } from "./pages/LogInPage"
import { NotificationSettingsPage } from "./pages/NotificationSettingsPage"
import { NotificationsPage } from "./pages/NotificationsPage"
import { PasskeysPage } from "./pages/PasskeysPage"
import { ProfilePage } from "./pages/ProfilePage"
import { ResetPasswordPage } from "./pages/ResetPasswordPage"
import { MobileSecondFactorPage } from "./pages/MobileSecondFactorPage"
import { SecondFactorPage } from "./pages/SecondFactorPage"
import { SecurityPage } from "./pages/SecurityPage"
import { SignedInPage } from "./pages/SignedInPage"
import { SignUpPage } from "./pages/SignUpPage"
import { initials } from "./services/profile-input"
import { notificationsQuery } from "./services/requests/notifications"
import { profileQuery } from "./services/requests/users"
import { navigate, resolveRoute, type Route, usePathname } from "./services/router"
import { SessionProvider, useSession } from "./services/session"

const useRoute = () => {
  const { email, pending, pendingEmailChange, pendingReset, pendingSecondFactor } = useSession()
  const pathname = usePathname()
  const route = resolveRoute(
    pathname,
    email !== undefined,
    pending !== undefined,
    pendingEmailChange !== undefined,
    pendingReset !== undefined,
    pendingSecondFactor !== undefined,
  )
  return { pathname, route, signedIn: email !== undefined }
}

// The signed-in pages carry the top navigation; the email-link relay page does not.
const hasNavigation = (route: Route, signedIn: boolean) => signedIn && !route.startsWith("/code-link/")

// The unread count and the profile photo come from queries the pages share, kept for the whole signed-in session.
const SignedInNavigation = ({ route }: { readonly route: Route }) => {
  const { email, dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const notifications = useQuery(notificationsQuery)
  // The page that shows the profile reloads it; here it is only read, and fetched when nothing else did.
  const { data: profile } = useQuery({ ...profileQuery(queryClient), refetchOnMount: false })
  useEffect(() => {
    if (notifications.error) dropIfUnauthenticated(notifications.error)
  }, [notifications.error, dropIfUnauthenticated])
  return (
    <TopNavigation
      current={route === "/activities" || route === "/activities/new" ? "activities" : route === "/notifications" ? "notifications" : "settings"}
      unreadCount={notifications.data?.unreadCount ?? 0}
      avatarUrl={profile?.avatarUrl ?? null}
      initials={initials({ fullName: profile?.fullName, username: profile?.username, email: profile?.email ?? email ?? "" })}
    />
  )
}

const Pages = () => {
  const { pendingEmailChange, clearEmailChange } = useSession()
  const { pathname, route } = useRoute()

  useEffect(() => {
    if (pathname !== route) navigate(route, { replace: true })
  }, [pathname, route])

  // Leaving the code page by any route cancels the pending email change (D18).
  const leftCodePage = pendingEmailChange !== undefined && pathname !== "/account/email/verify"
  useEffect(() => {
    if (leftCodePage) clearEmailChange()
  }, [leftCodePage, clearEmailChange])

  // The brand header shows on Log in; signed-in pages get it inside the top navigation.
  return (
    <>
      {route === "/login" ? <BrandHeader /> : null}
      <Page route={route} />
    </>
  )
}

const Page = ({ route }: { route: Route }) => {
  switch (route) {
    case "/login":
      return <LogInPage />
    case "/signup":
      return <SignUpPage />
    case "/verify":
      return <CheckEmailPage />
    case "/password-reset":
      return <ForgotPasswordPage />
    case "/password-reset/confirm":
      return <ResetPasswordPage />
    case "/second-factor":
      return <SecondFactorPage />
    case "/second-factor/mobile":
      return <MobileSecondFactorPage />
    case "/activities":
      return <ActivitiesPage />
    case "/activities/new":
      return <AddActivityPage />
    case "/notifications":
      return <NotificationsPage />
    case "/settings":
      return <SignedInPage />
    case "/settings/notifications":
      return <NotificationSettingsPage />
    case "/account/password":
      return <ChangePasswordPage />
    case "/account/email":
      return <ChangeEmailPage />
    case "/account/delete":
      return <DeleteUserPage />
    case "/account/devices":
      return <DevicesPage />
    case "/account/profile":
      return <ProfilePage />
    case "/account/security":
      return <SecurityPage />
    case "/account/security/passkeys":
      return <PasskeysPage />
    case "/account/security/passkeys/new":
      return <AddPasskeyPage />
    case "/account/email/verify":
      return <ConfirmEmailChangePage />
    case "/code-link/verify":
    case "/code-link/reset":
    case "/code-link/email-change":
      return <CodeLinkPage />
    default:
      return route satisfies never
  }
}

const Shell = () => {
  const { route, signedIn } = useRoute()
  return (
    <>
      {hasNavigation(route, signedIn) ? <SignedInNavigation route={route} /> : null}
      <div className="app-shell">
        <main className="app-card">
          <Pages />
        </main>
        <footer className="app-footer">
          <ApiStatus />
        </footer>
      </div>
    </>
  )
}

export const App = () => (
  <SessionProvider>
    <Shell />
  </SessionProvider>
)
