import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Button } from "../components/Button"
import { ErrorBanner } from "../components/ErrorBanner"
import { PasswordField } from "../components/PasswordField"
import { TextField } from "../components/TextField"
import { signUpErrorMessage } from "../services/messages"
import { signUp } from "../services/requests/auth"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FieldErrors {
  readonly email?: string
  readonly password?: string
  readonly confirmation?: string
}

const validate = (email: string, password: string, confirmation: string): FieldErrors => ({
  ...(emailPattern.test(email.trim()) ? {} : { email: "Enter a valid email address" }),
  ...(password.length >= 8 && password.length <= 128 ? {} : { password: "Password must be 8 to 128 characters" }),
  ...(password === confirmation ? {} : { confirmation: "Passwords do not match" }),
})

export const SignUpPage = () => {
  const { signIn } = useSession()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [errors, setErrors] = useState<FieldErrors>({})
  const mutation = useMutation({ mutationFn: signUp, onSuccess: (account) => signIn(account.email) })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    const found = validate(email, password, confirmation)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    mutation.mutate({ email, password })
  }

  return (
    <section className="page">
      <h1 className="page-title">Sign up</h1>
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          hint="8 to 128 characters"
          error={errors.password}
        />
        <PasswordField
          id="confirmation"
          label="Confirm password"
          autoComplete="new-password"
          value={confirmation}
          onChange={setConfirmation}
          error={errors.confirmation}
        />
        {mutation.isError ? <ErrorBanner>{signUpErrorMessage(mutation.error)}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending}>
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
