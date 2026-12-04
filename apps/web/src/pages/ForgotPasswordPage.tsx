import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { TextField } from "../components/field/TextField"
import { credentialsMessage, apiErrorMessage } from "../services/messages"
import { requestPasswordReset } from "../services/requests/auth"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const ForgotPasswordPage = () => {
  const { resetEmail, startReset, clearReset } = useSession()
  const [email, setEmail] = useState(resetEmail)
  const [edited, setEdited] = useState(false)
  const [invalidShown, setInvalidShown] = useState(false)
  const mutation = useMutation({
    mutationFn: requestPasswordReset,
    // Any 202 moves on, whether or not an account exists (D6, D10).
    onSuccess: ({ resetToken }, { email: sent }) => {
      startReset({ email: sent, resetToken })
      navigate("/password-reset/confirm")
    },
  })

  const valid = emailPattern.test(email.trim())

  const change = (value: string) => {
    setEmail(value)
    setEdited(true)
    if (emailPattern.test(value.trim())) setInvalidShown(false)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    if (!valid) {
      setEdited(true)
      setInvalidShown(true)
      return
    }
    mutation.mutate({ email: email.trim() })
  }

  return (
    <section className="page">
      <h1 className="page-title">Reset your password</h1>
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={change}
          onBlur={() => edited && setInvalidShown(!valid)}
          error={invalidShown ? credentialsMessage("invalidEmail") : undefined}
        />
        {mutation.isError ? <ErrorBanner>{apiErrorMessage(mutation.error, "forgotPassword")}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending} incomplete={!valid}>
          Send code
        </Button>
      </form>
      <p className="page-footer">
        <a
          href="/login"
          onClick={(event) => {
            clearReset()
            followLink("/login")(event)
          }}
        >
          Back to log in
        </a>
      </p>
    </section>
  )
}
