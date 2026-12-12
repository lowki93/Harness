import { useEffect } from "react"
import { ApiStatus } from "./components/feedback/ApiStatus"
import { BrandHeader } from "./components/brand/BrandHeader"
import { ChangeEmailPage } from "./pages/ChangeEmailPage"
import { ConfirmEmailChangePage } from "./pages/ConfirmEmailChangePage"
import { ChangePasswordPage } from "./pages/ChangePasswordPage"
import { CodeLinkPage } from "./pages/CodeLinkPage"
import { CheckEmailPage } from "./pages/CheckEmailPage"
import { DevicesPage } from "./pages/DevicesPage"
import { DeleteUserPage } from "./pages/DeleteUserPage"
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage"
import { LogInPage } from "./pages/LogInPage"
import { ProfilePage } from "./pages/ProfilePage"
import { ResetPasswordPage } from "./pages/ResetPasswordPage"
import { SecurityPage } from "./pages/SecurityPage"
import { SignedInPage } from "./pages/SignedInPage"
import { SignUpPage } from "./pages/SignUpPage"
import { navigate, resolveRoute, type Route, usePathname } from "./services/router"
import { SessionProvider, useSession } from "./services/session"

const Pages = () => {
  const { email, pending, pendingEmailChange, clearEmailChange, pendingReset } = useSession()
  const pathname = usePathname()
  const route = resolveRoute(
    pathname,
    email !== undefined,
    pending !== undefined,
    pendingEmailChange !== undefined,
    pendingReset !== undefined,
  )

  useEffect(() => {
    if (pathname !== route) navigate(route, { replace: true })
  }, [pathname, route])

  // Leaving the code page by any route cancels the pending email change (D18).
  const leftCodePage = pendingEmailChange !== undefined && pathname !== "/account/email/verify"
  useEffect(() => {
    if (leftCodePage) clearEmailChange()
  }, [leftCodePage, clearEmailChange])

  // The brand header shows only on the root screens; pushed screens start with their Back row.
  const isRoot = route === "/login" || route === "/"
  return (
    <>
      {isRoot ? <BrandHeader /> : null}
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
    case "/":
      return <SignedInPage />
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

export const App = () => (
  <SessionProvider>
    <div className="app-shell">
      <main className="app-card">
        <Pages />
      </main>
      <footer className="app-footer">
        <ApiStatus />
      </footer>
    </div>
  </SessionProvider>
)
