import { useMutation } from "@tanstack/react-query"
import { Button } from "../components/control/Button"
import { logOut } from "../services/requests/auth"
import { useSession } from "../services/session"

export const SignedInPage = () => {
  const { email, signOut } = useSession()
  // Local state is cleared whether or not the request succeeds (AC11).
  const mutation = useMutation({ mutationFn: logOut, onSettled: () => signOut() })

  return (
    <section className="page">
      <h1 className="sr-only">Signed in</h1>
      <div className="account-card">
        <p className="account-label">Signed in as</p>
        <p className="mono">{email}</p>
      </div>
      <Button variant="secondary" loading={mutation.isPending} onClick={() => mutation.mutate()}>
        Log out
      </Button>
    </section>
  )
}
