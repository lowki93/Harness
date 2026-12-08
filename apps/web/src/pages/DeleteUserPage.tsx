import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { apiErrorMessage, credentialsMessage, userDeletedMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { deleteUser } from "../services/requests/users"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

const isIncorrectPassword = (error: unknown) => error instanceof HttpError && error.code === "incorrect_password"

export const DeleteUserPage = () => {
  const { signOut, dropIfUnauthenticated } = useSession()
  const [password, setPassword] = useState("")
  const [missing, setMissing] = useState(false)
  const mutation = useMutation({
    mutationFn: deleteUser,
    onSuccess: () => signOut(userDeletedMessage),
    onError: dropIfUnauthenticated,
  })

  const change = (value: string) => {
    setPassword(value)
    if (value.length > 0) setMissing(false)
    mutation.reset()
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    if (password.length === 0) {
      setMissing(true)
      return
    }
    mutation.mutate({ currentPassword: password })
  }

  const incorrect = mutation.isError && isIncorrectPassword(mutation.error)
  const fieldError = incorrect
    ? apiErrorMessage(mutation.error, "deleteUser")
    : missing
      ? credentialsMessage("missingPassword")
      : undefined
  const bannerError = mutation.isError && !incorrect

  return (
    <section className="page">
      <PageBar title="Delete account" href="/account/security" onBack={followLink("/account/security")} />
      <p>Deleting your account is permanent and cannot be undone. All your data will be erased.</p>
      <form className="page-form" onSubmit={submit} noValidate>
        <PasswordField
          id="current"
          label="Current password"
          autoComplete="current-password"
          value={password}
          onChange={change}
          error={fieldError}
        />
        {bannerError ? <ErrorBanner>{apiErrorMessage(mutation.error, "deleteUser")}</ErrorBanner> : null}
        <Button type="submit" variant="danger" loading={mutation.isPending} incomplete={password.length === 0}>
          Delete account
        </Button>
      </form>
    </section>
  )
}
