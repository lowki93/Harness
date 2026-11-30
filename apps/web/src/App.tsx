import { useEffect } from "react"
import { ApiStatus } from "./components/ApiStatus"
import { LogInPage } from "./pages/LogInPage"
import { SignedInPage } from "./pages/SignedInPage"
import { SignUpPage } from "./pages/SignUpPage"
import { navigate, resolveRoute, usePathname } from "./services/router"
import { SessionProvider, useSession } from "./services/session"

const Pages = () => {
  const { email } = useSession()
  const pathname = usePathname()
  const route = resolveRoute(pathname, email !== undefined)

  useEffect(() => {
    if (pathname !== route) navigate(route, { replace: true })
  }, [pathname, route])

  switch (route) {
    case "/login":
      return <LogInPage />
    case "/signup":
      return <SignUpPage />
    case "/":
      return <SignedInPage />
    default:
      return route satisfies never
  }
}

export const App = () => (
  <SessionProvider>
    <main>
      <h1>Harness</h1>
      <Pages />
      <ApiStatus />
    </main>
  </SessionProvider>
)
