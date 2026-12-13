import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useEffect, useState } from "react"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { CodeField, codeLength } from "../components/field/CodeField"
import { apiErrorMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { confirmEmailChange, profileKey, resendEmailChange } from "../services/requests/users"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const cooldownSeconds = 60

const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`

// Wrong or expired codes belong under the boxes; everything else goes in the banner (D13).
const isCodeError = (error: unknown) => error instanceof HttpError && (error.code === "incorrect_code" || error.code === "code_expired")

export const ConfirmEmailChangePage = () => {
  const { pendingEmailChange, confirmEmailChange: storeEmail, dropIfUnauthenticated, incomingCode, clearIncomingCode } = useSession()
  const [code, setCode] = useState("")
  const [endsAt, setEndsAt] = useState(() => Date.now() + cooldownSeconds * 1000)
  const [remaining, setRemaining] = useState(cooldownSeconds)

  const queryClient = useQueryClient()

  const confirmation = useMutation({
    mutationFn: confirmEmailChange,
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile)
      storeEmail(profile.email)
      navigate("/settings")
    },
    onError: dropIfUnauthenticated,
  })
  const resend = useMutation({
    mutationFn: resendEmailChange,
    onSuccess: () => {
      confirmation.reset()
      setCode("")
      setEndsAt(Date.now() + cooldownSeconds * 1000)
      setRemaining(cooldownSeconds)
    },
    onError: dropIfUnauthenticated,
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
    if (incomingCode?.kind !== "confirmEmail") return
    confirmation.reset()
    setCode(incomingCode.code)
    clearIncomingCode()
  }, [incomingCode, clearIncomingCode, confirmation.reset])

  if (!pendingEmailChange) return null
  const { email } = pendingEmailChange

  const change = (value: string) => {
    confirmation.reset()
    setCode(value)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (confirmation.isPending || code.length < codeLength) return
    resend.reset()
    confirmation.mutate({ code })
  }

  const sendAgain = () => {
    confirmation.reset()
    resend.mutate()
  }

  const fieldError = confirmation.isError && isCodeError(confirmation.error) ? apiErrorMessage(confirmation.error, "confirmEmail") : undefined
  const bannerError = [confirmation, resend].find((mutation) => mutation.isError && !isCodeError(mutation.error))
  const counting = remaining > 0

  return (
    <section className="page">
      <PageBar title="Check your email" href="/settings" onBack={followLink("/settings")} />
      <p className="page-lead">
        We sent a 6-digit code to <span className="page-email">{email}</span>
      </p>
      <form className="page-form" onSubmit={submit} noValidate>
        <CodeField id="code" value={code} onChange={change} hint="Valid for 15 minutes" error={fieldError} autoFocus />
        {bannerError ? <ErrorBanner>{apiErrorMessage(bannerError.error, "confirmEmail")}</ErrorBanner> : null}
        <Button type="submit" loading={confirmation.isPending} incomplete={code.length < codeLength}>
          Verify
        </Button>
        <Button variant="secondary" disabled={counting} loading={resend.isPending} onClick={sendAgain}>
          {counting ? `Resend code in ${formatCountdown(remaining)}` : "Resend code"}
        </Button>
        <p className="sr-only" role="status">
          {counting ? `You can request a new code in ${cooldownSeconds} seconds` : "You can request a new code now"}
        </p>
      </form>
    </section>
  )
}
