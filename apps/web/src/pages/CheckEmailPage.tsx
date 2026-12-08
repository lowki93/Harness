import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useEffect, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { CodeField, codeLength } from "../components/field/CodeField"
import { apiErrorMessage } from "../services/messages"
import { resendVerification, verify } from "../services/requests/auth"
import { HttpError } from "../services/requests/errors"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

const cooldownSeconds = 60

const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`

const isUnauthenticated = (error: unknown) => error instanceof HttpError && error.status === 401

// Wrong or expired codes belong under the boxes; everything else goes in the banner (D18).
const isCodeError = (error: unknown) => error instanceof HttpError && (error.code === "incorrect_code" || error.code === "code_expired")

export const CheckEmailPage = () => {
  const { pending, signIn, clearVerification, incomingCode, clearIncomingCode } = useSession()
  const [code, setCode] = useState("")
  const [endsAt, setEndsAt] = useState(() => Date.now() + cooldownSeconds * 1000)
  const [remaining, setRemaining] = useState(cooldownSeconds)

  // A stale token (401) drops the pending verification; the router then shows Log in with no banner (D25).
  const dropIfStale = (error: unknown) => {
    if (isUnauthenticated(error)) clearVerification()
  }

  const verification = useMutation({ mutationFn: verify, onSuccess: (account) => signIn(account.email), onError: dropIfStale })
  const resend = useMutation({
    mutationFn: resendVerification,
    onSuccess: () => {
      verification.reset()
      setCode("")
      setEndsAt(Date.now() + cooldownSeconds * 1000)
      setRemaining(cooldownSeconds)
    },
    onError: dropIfStale,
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

  // A code from the email link replaces the field; the user still taps Verify (D8, D10).
  useEffect(() => {
    if (incomingCode?.kind !== "verifyEmail") return
    verification.reset()
    setCode(incomingCode.code)
    clearIncomingCode()
  }, [incomingCode, clearIncomingCode, verification.reset])

  if (!pending) return null
  const { email, verificationToken } = pending

  const change = (value: string) => {
    verification.reset()
    setCode(value)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (verification.isPending || code.length < codeLength) return
    resend.reset()
    verification.mutate({ verificationToken, code })
  }

  const sendAgain = () => {
    verification.reset()
    resend.mutate({ verificationToken })
  }

  const fieldError = verification.isError && isCodeError(verification.error) ? apiErrorMessage(verification.error, "verify") : undefined
  const bannerError = [verification, resend].find((mutation) => mutation.isError && !isCodeError(mutation.error) && !isUnauthenticated(mutation.error))
  const counting = remaining > 0

  return (
    <section className="page">
      <h1 className="page-title">Check your email</h1>
      <p className="page-lead">
        We sent a 6-digit code to <span className="page-email">{email}</span>
      </p>
      <form className="page-form" onSubmit={submit} noValidate>
        <CodeField id="code" value={code} onChange={change} hint="Valid for 15 minutes" error={fieldError} autoFocus />
        {bannerError ? <ErrorBanner>{apiErrorMessage(bannerError.error, "verify")}</ErrorBanner> : null}
        <Button type="submit" loading={verification.isPending} incomplete={code.length < codeLength}>
          Verify
        </Button>
        <Button variant="secondary" disabled={counting} loading={resend.isPending} onClick={sendAgain}>
          {counting ? `Resend code in ${formatCountdown(remaining)}` : "Resend code"}
        </Button>
        <p className="sr-only" role="status">
          {counting ? `You can request a new code in ${cooldownSeconds} seconds` : "You can request a new code now"}
        </p>
      </form>
      <p className="page-footer">
        Wrong email?{" "}
        <a
          href="/login"
          onClick={(event) => {
            clearVerification()
            followLink("/login")(event)
          }}
        >
          Back to log in
        </a>
      </p>
    </section>
  )
}
