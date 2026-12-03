import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { TextField } from "../components/field/TextField"
import type { CredentialsError } from "../services/credentials-error"
import { apiErrorMessage, credentialsMessage } from "../services/messages"
import { signUp } from "../services/requests/auth"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FieldErrors {
  readonly email?: CredentialsError
  readonly password?: CredentialsError
  readonly confirmation?: CredentialsError
}

const validate = (email: string, password: string, confirmation: string): FieldErrors => ({
  ...(emailPattern.test(email.trim()) ? {} : { email: "invalidEmail" as const }),
  ...(password.length >= 8 && password.length <= 128 ? {} : { password: "invalidPassword" as const }),
  ...(password === confirmation ? {} : { confirmation: "passwordsDiffer" as const }),
})

type Field = keyof FieldErrors

export const SignUpPage = () => {
  const { signIn, startVerification } = useSession()
  const [values, setValues] = useState({ email: "", password: "", confirmation: "" })
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  const mutation = useMutation({
    mutationFn: signUp,
    onSuccess: (outcome) => {
      if (outcome.status === "signedIn") return signIn(outcome.email)
      startVerification(outcome)
      navigate("/verify")
    },
  })
  const { email, password, confirmation } = values

  const found = validate(email, password, confirmation)
  const valid = Object.keys(found).length === 0

  const change = (field: Field, value: string) => {
    const next = { ...values, [field]: value }
    const nextFound = validate(next.email, next.password, next.confirmation)
    setValues(next)
    setEdited((previous) => new Set(previous).add(field))
    if (!nextFound[field]) setShown((previous) => ({ ...previous, [field]: undefined }))
  }

  const blur = (field: Field) => {
    if (!edited.has(field)) return
    setShown((previous) => ({
      ...previous,
      [field]: found[field],
      // The confirmation depends on the password, refresh it once the password is left (D6).
      ...(field === "password" && edited.has("confirmation") ? { confirmation: found.confirmation } : {}),
    }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    if (!valid) {
      setEdited(new Set<Field>(["email", "password", "confirmation"]))
      setShown(found)
      return
    }
    mutation.mutate({ email, password })
  }

  const errorText = (field: Field) => {
    const error = shown[field]
    return error ? credentialsMessage(error) : undefined
  }

  return (
    <section className="page">
      <h1 className="page-title">Sign up</h1>
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(value) => change("email", value)} onBlur={() => blur("email")} error={errorText("email")} />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          value={password}
          onChange={(value) => change("password", value)}
          onBlur={() => blur("password")}
          hint="8 to 128 characters"
          error={errorText("password")}
        />
        <PasswordField
          id="confirmation"
          label="Confirm password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(value) => change("confirmation", value)}
          onBlur={() => blur("confirmation")}
          error={errorText("confirmation")}
        />
        {mutation.isError ? <ErrorBanner>{apiErrorMessage(mutation.error, "signUp")}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending} incomplete={!valid}>
          Sign up
        </Button>
      </form>
      <p className="page-footer">
        Already have an account?{" "}
        <a href="/login" onClick={followLink("/login")}>
          Log in
        </a>
      </p>
    </section>
  )
}
