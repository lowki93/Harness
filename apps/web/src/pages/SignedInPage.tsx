import { useMutation } from "@tanstack/react-query"
import { logOut } from "../services/requests/auth"
import { useSession } from "../services/session"

export const SignedInPage = () => {
  const { email, signOut } = useSession()
  // Local state is cleared whether or not the request succeeds (AC11).
  const mutation = useMutation({ mutationFn: logOut, onSettled: () => signOut() })

  return (
    <section>
      <h2>Signed in</h2>
      <p>{email}</p>
      <button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
        Log out
      </button>
    </section>
  )
}
