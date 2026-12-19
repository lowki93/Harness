import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { CodeField, codeLength } from "../components/field/CodeField"
import { apiErrorMessage, secondFactorExpiredMessage } from "../services/messages"
import { authenticateWithPasskey, passkeyFailureMessage } from "../services/passkey-authentication"
import { sendSecondFactorCode, verifySecondFactorCode } from "../services/requests/auth"
import { HttpError } from "../services/requests/errors"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const isExpired = (error: unknown) => error instanceof HttpError && error.code === "code_expired"

// Wrong codes belong under the boxes; everything else goes in the banner.
const isWrongCode = (error: unknown) => error instanceof HttpError && error.code === "incorrect_code"

export const SecondFactorPage = () => {
  const { pendingSecondFactor, clearSecondFactor, showNotice, signIn } = useSession()
  const [code, setCode] = useState("")
  const [codeSent, setCodeSent] = useState(false)

  // An expired step (5 minutes, or the 5th wrong code) ends here: back to the password with a message (AC9, AC10).
  const leave = (error: unknown) => {
    if (!isExpired(error)) return
    clearSecondFactor()
    showNotice(secondFactorExpiredMessage)
    navigate("/login")
  }

  const passkey = useMutation({ mutationFn: authenticateWithPasskey, onSuccess: (account) => signIn(account.email), onError: leave })
  const send = useMutation({ mutationFn: sendSecondFactorCode, onSuccess: () => setCodeSent(true), onError: leave })
  const verification = useMutation({ mutationFn: verifySecondFactorCode, onSuccess: (account) => signIn(account.email), onError: leave })

  if (!pendingSecondFactor) return null
  const { secondFactorToken } = pendingSecondFactor
  const busy = passkey.isPending || send.isPending || verification.isPending

  const usePasskey = () => {
    send.reset()
    verification.reset()
    passkey.mutate(secondFactorToken)
  }

  const sendCode = () => {
    passkey.reset()
    verification.reset()
    setCode("")
    send.mutate(secondFactorToken)
  }

  const change = (value: string) => {
    verification.reset()
    setCode(value)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || code.length < codeLength) return
    passkey.reset()
    verification.mutate({ secondFactorToken, code })
  }

  const fieldError = verification.isError && isWrongCode(verification.error) ? apiErrorMessage(verification.error, "secondFactor") : undefined
  const bannerError = passkey.isError
    ? passkeyFailureMessage(passkey.error)
    : send.isError
      ? apiErrorMessage(send.error, "secondFactor")
      : verification.isError && !isWrongCode(verification.error)
        ? apiErrorMessage(verification.error, "secondFactor")
        : undefined

  return (
    <section className="page">
      <h1 className="page-title">Confirm it's you</h1>
      <p className="page-lead">Use your passkey, or get a code by email.</p>
      <div className="page-form">
        <Button loading={passkey.isPending} disabled={busy && !passkey.isPending} onClick={usePasskey}>
          Use your passkey
        </Button>
        <Button variant="secondary" loading={send.isPending} disabled={busy && !send.isPending} onClick={sendCode}>
          {codeSent ? "Send a new code" : "Send me a code by email"}
        </Button>
      </div>
      {codeSent ? (
        <form className="page-form" onSubmit={submit} noValidate>
          <CodeField id="code" value={code} onChange={change} hint="Valid for 5 minutes" error={fieldError} autoFocus />
          <Button type="submit" loading={verification.isPending} incomplete={code.length < codeLength}>
            Verify
          </Button>
        </form>
      ) : null}
      {bannerError ? <ErrorBanner>{bannerError}</ErrorBanner> : null}
      <p className="page-footer">
        <a
          href="/login"
          onClick={(event) => {
            clearSecondFactor()
            followLink("/login")(event)
          }}
        >
          Back to log in
        </a>
      </p>
    </section>
  )
}
