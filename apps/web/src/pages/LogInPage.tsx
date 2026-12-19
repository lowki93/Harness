import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { TextField } from "../components/field/TextField"
import type { CredentialsError } from "../services/credentials-error"
import { apiErrorMessage, credentialsMessage } from "../services/messages"
import { logIn } from "../services/requests/auth"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

type Field = "email" | "password"
type FieldErrors = Partial<Record<Field, CredentialsError>>

// Log in only checks the fields are filled, it never reveals the sign-up rules (D3).
const validate = (email: string, password: string): FieldErrors => ({
  ...(email.trim() === "" ? { email: "missingEmail" as const } : {}),
  ...(password === "" ? { password: "missingPassword" as const } : {}),
})

export const LogInPage = () => {
  const { signIn, startVerification, startSecondFactor, notice, prepareReset } = useSession()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  const mutation = useMutation({
    mutationFn: logIn,
    onSuccess: (outcome) => {
      if (outcome.status === "signedIn") return signIn(outcome.email)
      if (outcome.status === "secondFactorRequired") {
        startSecondFactor({ secondFactorToken: outcome.secondFactorToken })
        navigate("/second-factor")
        return
      }
      startVerification(outcome)
      navigate("/verify")
    },
  })

  const found = validate(email, password)
  const valid = Object.keys(found).length === 0

  const change = (field: Field, value: string) => {
    const next = validate(field === "email" ? value : email, field === "password" ? value : password)
    ;(field === "email" ? setEmail : setPassword)(value)
    setEdited((previous) => new Set(previous).add(field))
    if (!next[field]) setShown((previous) => ({ ...previous, [field]: undefined }))
  }

  const blur = (field: Field) => {
    if (edited.has(field)) setShown((previous) => ({ ...previous, [field]: found[field] }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    if (!valid) {
      setEdited(new Set<Field>(["email", "password"]))
      setShown(found)
      return
    }
    mutation.mutate({ email, password })
  }

  const message = mutation.isError ? apiErrorMessage(mutation.error, "logIn") : notice
  const errorText = (field: Field) => {
    const error = shown[field]
    return error ? credentialsMessage(error) : undefined
  }

  return (
    <section className="page">
      <h1 className="page-title">Log in</h1>
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(value) => change("email", value)}
          onBlur={() => blur("email")}
          error={errorText("email")}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => change("password", value)}
          onBlur={() => blur("password")}
          error={errorText("password")}
        />
        <p className="page-footer">
          <a
            href="/password-reset"
            onClick={(event) => {
              prepareReset(email.trim())
              followLink("/password-reset")(event)
            }}
          >
            Forgot password?
          </a>
        </p>
        {message ? <ErrorBanner>{message}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending} incomplete={!valid}>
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
