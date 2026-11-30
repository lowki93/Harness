import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { PasswordField } from "../components/PasswordField"
import { logInErrorMessage } from "../services/messages"
import { logIn } from "../services/requests/auth"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

export const LogInPage = () => {
  const { signIn, notice } = useSession()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const mutation = useMutation({ mutationFn: logIn, onSuccess: (account) => signIn(account.email) })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!mutation.isPending) mutation.mutate({ email, password })
  }

  const message = mutation.isError ? logInErrorMessage(mutation.error) : notice

  return (
    <section>
      <h2>Log in</h2>
      <form onSubmit={submit} noValidate>
        <div>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <PasswordField id="password" label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
        {message ? <p role="alert">{message}</p> : null}
        <button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p>
        No account yet?{" "}
        <a href="/signup" onClick={followLink("/signup")}>
          Sign up
        </a>
      </p>
    </section>
  )
}
