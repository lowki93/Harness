import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { TextField } from "../components/field/TextField"
import type { CredentialsError } from "../services/credentials-error"
import { apiErrorMessage, credentialsMessage } from "../services/messages"
import { logIn } from "../services/requests/auth"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

export const LogInPage = () => {
  const { signIn, notice } = useSession()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [credentialsError, setCredentialsError] = useState<CredentialsError>()
  const mutation = useMutation({ mutationFn: logIn, onSuccess: (account) => signIn(account.email) })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    if (email.trim() === "" || password === "") {
      setCredentialsError("missingInput")
      return
    }
    setCredentialsError(undefined)
    mutation.mutate({ email, password })
  }

  const message = credentialsError
    ? credentialsMessage(credentialsError)
    : mutation.isError
      ? apiErrorMessage(mutation.error, "logIn")
      : notice

  return (
    <section className="page">
      <h1 className="page-title">Log in</h1>
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} />
        <PasswordField id="password" label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
        {message ? <ErrorBanner>{message}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending}>
          Log in
        </Button>
      </form>
      <p className="page-footer">
        No account yet?{" "}
        <a href="/signup" onClick={followLink("/signup")}>
          Sign up
        </a>
      </p>
    </section>
  )
}
