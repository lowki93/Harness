import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useEffect, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { CodeField, codeLength } from "../components/field/CodeField"
import { PasswordField } from "../components/field/PasswordField"
import { apiErrorMessage, credentialsMessage, passwordChangedMessage } from "../services/messages"
import { requestPasswordReset, resetPassword } from "../services/requests/auth"
import { HttpError } from "../services/requests/errors"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const cooldownSeconds = 60

const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`

const passwordFits = (password: string) => password.length >= 8 && password.length <= 128

// Wrong or expired codes belong under the boxes; everything else goes in the banner (D12).
const isCodeError = (error: unknown) => error instanceof HttpError && (error.code === "incorrect_code" || error.code === "code_expired")

export const ResetPasswordPage = () => {
  const { pendingReset, startReset, clearReset, signIn, showNotice, incomingCode, clearIncomingCode } = useSession()
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [edited, setEdited] = useState(false)
  const [passwordInvalidShown, setPasswordInvalidShown] = useState(false)
  const [endsAt, setEndsAt] = useState(() => Date.now() + cooldownSeconds * 1000)
  const [remaining, setRemaining] = useState(cooldownSeconds)

  // A User with passkeys gets no session: the password changed, they log in again with their second factor (D27).
  const reset = useMutation({
    mutationFn: resetPassword,
    onSuccess: (outcome) => {
      if (outcome.status === "signedIn") return signIn(outcome.email)
      clearReset()
      showNotice(passwordChangedMessage)
      navigate("/login")
    },
  })
  // Resend asks for a fresh code and replaces the token (D16).
  const resend = useMutation({
    mutationFn: requestPasswordReset,
    onSuccess: ({ resetToken }, { email }) => {
      startReset({ email, resetToken })
      reset.reset()
      setCode("")
      setEndsAt(Date.now() + cooldownSeconds * 1000)
      setRemaining(cooldownSeconds)
    },
  })

  // Derived from the deadline, not from counted ticks, so a throttled background tab catches up.
  useEffect(() => {
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setRemaining(left)
      if (left === 0) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [endsAt])

  // A code from the email link replaces the field; the user still types the password and submits (D8, D10).
  useEffect(() => {
    if (incomingCode?.kind !== "resetPassword") return
    reset.reset()
    setCode(incomingCode.code)
    clearIncomingCode()
  }, [incomingCode, clearIncomingCode, reset.reset])

  if (!pendingReset) return null
  const { email, resetToken } = pendingReset

  const fits = passwordFits(password)
  const complete = code.length >= codeLength && fits

  const changeCode = (value: string) => {
    reset.reset()
    setCode(value)
  }

  const changePassword = (value: string) => {
    setPassword(value)
    setEdited(true)
    if (passwordFits(value)) setPasswordInvalidShown(false)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (reset.isPending) return
    if (!fits) {
      setEdited(true)
      setPasswordInvalidShown(true)
    }
    if (!complete) return
    resend.reset()
    reset.mutate({ resetToken, code, newPassword: password })
  }

  const sendAgain = () => {
    reset.reset()
    resend.mutate({ email })
  }

  const fieldError = reset.isError && isCodeError(reset.error) ? apiErrorMessage(reset.error, "resetPassword") : undefined
  const bannerError = [reset, resend].find((mutation) => mutation.isError && !isCodeError(mutation.error))
  const counting = remaining > 0

  return (
    <section className="page">
      <h1 className="page-title">Choose a new password</h1>
      <p className="page-lead">
        If an account exists for <span className="page-email">{email}</span>, we sent a code
      </p>
      <form className="page-form" onSubmit={submit} noValidate>
        <CodeField id="code" value={code} onChange={changeCode} hint="Valid for 15 minutes" error={fieldError} autoFocus />
        <PasswordField
          id="new-password"
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={changePassword}
          onBlur={() => edited && setPasswordInvalidShown(!fits)}
          hint="8 to 128 characters"
          error={passwordInvalidShown ? credentialsMessage("invalidPassword") : undefined}
        />
        {bannerError ? <ErrorBanner>{apiErrorMessage(bannerError.error, "resetPassword")}</ErrorBanner> : null}
        <Button type="submit" loading={reset.isPending} incomplete={!complete}>
          Reset password
        </Button>
        <Button variant="secondary" disabled={counting} loading={resend.isPending} onClick={sendAgain}>
          {counting ? `Resend code in ${formatCountdown(remaining)}` : "Resend code"}
        </Button>
        <p className="sr-only" role="status">
          {counting ? `You can request a new code in ${cooldownSeconds} seconds` : "You can request a new code now"}
        </p>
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
