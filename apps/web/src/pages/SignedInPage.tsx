import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { Button } from "../components/control/Button"
import { logOut } from "../services/requests/auth"
import { navigate } from "../services/router"
import { useSession } from "../services/session"

export const SignedInPage = () => {
  const { email, signOut, status, clearStatus } = useSession()
  // Local state is cleared whether or not the request succeeds (AC11).
  const mutation = useMutation({ mutationFn: logOut, onSettled: () => signOut() })

  // The live region is always mounted and filled after mount, so screen readers announce the change.
  const [shown, setShown] = useState<string>()
  useEffect(() => {
    if (status) setShown(status)
  }, [status])

  const open = (path: "/account/email" | "/account/password" | "/account/devices" | "/account/delete") => {
    clearStatus()
    navigate(path)
  }

  return (
    <section className="page">
      <h1 className="sr-only">Signed in</h1>
      <div className="account-card">
        <p className="account-label">Signed in as</p>
        <p className="mono">{email}</p>
        <p className="account-status" role="status">
          {shown}
        </p>
      </div>
      <Button variant="secondary" onClick={() => open("/account/email")}>
        Change email
      </Button>
      <Button variant="secondary" onClick={() => open("/account/password")}>
        Change password
      </Button>
      <Button variant="secondary" onClick={() => open("/account/devices")}>
        Devices
      </Button>
      <Button variant="secondary" loading={mutation.isPending} onClick={() => mutation.mutate()}>
        Log out
      </Button>
      <Button variant="danger" onClick={() => open("/account/delete")}>
        Delete account
      </Button>
    </section>
  )
}
