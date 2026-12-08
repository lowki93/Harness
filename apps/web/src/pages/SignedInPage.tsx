import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { ProfileCard } from "../components/content/ProfileCard"
import { Button } from "../components/control/Button"
import { logOut } from "../services/requests/auth"
import { profileQuery } from "../services/requests/users"
import { navigate } from "../services/router"
import { useSession } from "../services/session"

export const SignedInPage = () => {
  const { email, signOut, status, clearStatus } = useSession()
  const queryClient = useQueryClient()
  // Local state is cleared whether or not the request succeeds (AC11).
  const mutation = useMutation({ mutationFn: logOut, onSettled: () => signOut() })
  // Written by the live stream; reloaded when the screen is shown while the stream is not live (AC7, AC9).
  const { data: profile, isPending } = useQuery(profileQuery(queryClient))

  // The live region is always mounted and filled after mount, so screen readers announce the change.
  const [shown, setShown] = useState<string>()
  useEffect(() => {
    if (status) setShown(status)
  }, [status])

  const open = (path: "/account/profile" | "/account/email" | "/account/password" | "/account/devices" | "/account/delete") => {
    clearStatus()
    navigate(path)
  }

  return (
    <section className="page">
      <h1 className="sr-only">Signed in</h1>
      <ProfileCard
        email={profile?.email ?? email ?? ""}
        username={profile?.username}
        fullName={profile?.fullName}
        avatarUrl={profile?.avatarUrl}
        loading={isPending}
      >
        <p className="account-status" role="status">
          {shown}
        </p>
      </ProfileCard>
      <Button onClick={() => open("/account/profile")}>Edit profile</Button>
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
