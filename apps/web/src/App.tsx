import { useEffect } from "react"
import { ApiStatus } from "./components/feedback/ApiStatus"
import { BrandHeader } from "./components/brand/BrandHeader"
import { CheckEmailPage } from "./pages/CheckEmailPage"
import { LogInPage } from "./pages/LogInPage"
import { SignedInPage } from "./pages/SignedInPage"
import { SignUpPage } from "./pages/SignUpPage"
import { navigate, resolveRoute, usePathname } from "./services/router"
import { SessionProvider, useSession } from "./services/session"

const Pages = () => {
  const { email, pending } = useSession()
  const pathname = usePathname()
  const route = resolveRoute(pathname, email !== undefined, pending !== undefined)

  useEffect(() => {
    if (pathname !== route) navigate(route, { replace: true })
  }, [pathname, route])

  switch (route) {
    case "/login":
      return <LogInPage />
    case "/signup":
      return <SignUpPage />
    case "/verify":
      return <CheckEmailPage />
    case "/":
      return <SignedInPage />
    default:
      return route satisfies never
  }
}

export const App = () => (
  <SessionProvider>
    <div className="app-shell">
      <main className="app-card">
        <BrandHeader />
        <Pages />
      </main>
      <footer className="app-footer">
        <ApiStatus />
      </footer>
    </div>
  </SessionProvider>
)
