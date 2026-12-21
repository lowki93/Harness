import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useEffect, useRef, useState } from "react"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { TextField } from "../components/field/TextField"
import {
  apiErrorMessage,
  credentialsMessage,
  passkeyAddCancelledMessage,
  passkeyNameMessage,
} from "../services/messages"
import { PasskeyPromptError } from "../services/passkey-authentication"
import { defaultPasskeyName, registerPasskey } from "../services/passkey-registration"
import { HttpError } from "../services/requests/errors"
import { addPasskey, requestRegistrationOptions } from "../services/requests/passkeys"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const maxNameLength = 64

const isIncorrectPassword = (error: unknown) => error instanceof HttpError && error.code === "incorrect_password"
const isUnauthenticated = (error: unknown) => error instanceof HttpError && error.status === 401

type Options = Awaited<ReturnType<typeof requestRegistrationOptions>>

// Two steps on one page: the current password (which also fetches the challenge), then the name and the browser prompt (AC1).
export const AddPasskeyPage = () => {
  const { dropIfUnauthenticated } = useSession()
  const [password, setPassword] = useState("")
  const [missingPassword, setMissingPassword] = useState(false)
  const [options, setOptions] = useState<Options>()
  const [name, setName] = useState(() => defaultPasskeyName(navigator.userAgent))
  const [nameProblem, setNameProblem] = useState<"missing" | "length">()
  // The failed save that sent the User back to the password step; its copy is formatted at render.
  const [restart, setRestart] = useState<{ readonly error: unknown }>()
  const nameRef = useRef<HTMLDivElement>(null)
  const passwordRef = useRef<HTMLDivElement>(null)

  const start = useMutation({
    mutationFn: requestRegistrationOptions,
    onSuccess: (received) => {
      // The password has done its job: it is not kept any longer.
      setPassword("")
      save.reset()
      setOptions(received)
    },
    onError: dropIfUnauthenticated,
  })

  const save = useMutation({
    mutationFn: async ({ received, trimmed }: { readonly received: Options; readonly trimmed: string }) =>
      addPasskey({ name: trimmed, response: await registerPasskey(received) }),
    onSuccess: ({ name: saved }) => navigate("/account/security/passkeys", { state: { passkeyAdded: saved } }),
    onError: (error) => {
      dropIfUnauthenticated(error)
      // The server consumes the challenge on every verify attempt, and it expires after 5 minutes: any failed save goes back to the password for fresh options.
      // A cancelled prompt never reached the server, so the challenge is still good and the User retries on the name step.
      if (error instanceof PasskeyPromptError || isUnauthenticated(error)) return
      setOptions(undefined)
      setRestart({ error })
    },
  })

  // The password step is replaced by the name step: move focus to the new field so keyboard and screen reader follow.
  useEffect(() => {
    if (options) nameRef.current?.querySelector("input")?.focus()
    else if (restart) passwordRef.current?.querySelector("input")?.focus()
  }, [options, restart])

  const submitPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (start.isPending) return
    start.reset()
    setRestart(undefined)
    if (password.length === 0) {
      setMissingPassword(true)
      return
    }
    start.mutate(password)
  }

  const changePassword = (value: string) => {
    setPassword(value)
    if (value.length > 0) setMissingPassword(false)
    start.reset()
  }

  const submitName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!options || save.isPending) return
    save.reset()
    const trimmed = name.trim()
    if (trimmed.length === 0 || trimmed.length > maxNameLength) {
      setNameProblem(trimmed.length === 0 ? "missing" : "length")
      return
    }
    save.mutate({ received: options, trimmed })
  }

  const changeName = (value: string) => {
    setName(value)
    setNameProblem(undefined)
    save.reset()
  }

  const incorrect = start.isError && isIncorrectPassword(start.error)
  const passwordError = incorrect ? apiErrorMessage(start.error, "passkeys") : missingPassword ? credentialsMessage("missingPassword") : undefined
  const startBanner = start.isError && !incorrect && !isUnauthenticated(start.error) ? apiErrorMessage(start.error, "passkeys") : undefined
  const saveBanner = !save.isError || isUnauthenticated(save.error)
    ? undefined
    : save.error instanceof PasskeyPromptError
      ? passkeyAddCancelledMessage
      : apiErrorMessage(save.error, "passkeys")

  return (
    <section className="page">
      <PageBar title="Add a passkey" href="/account/security/passkeys" onBack={followLink("/account/security/passkeys")} />
      {options ? (
        <form className="page-form" onSubmit={submitName} noValidate>
          <p className="page-lead">Name this passkey so you can tell it apart, then follow your browser's prompt.</p>
          <div ref={nameRef}>
            <TextField
              id="passkey-name"
              label="Passkey name"
              type="text"
              autoComplete="off"
              value={name}
              onChange={changeName}
              error={nameProblem ? passkeyNameMessage(nameProblem) : undefined}
            />
          </div>
          {saveBanner ? <ErrorBanner>{saveBanner}</ErrorBanner> : null}
          <Button type="submit" loading={save.isPending}>
            Add passkey
          </Button>
        </form>
      ) : (
        <form className="page-form" onSubmit={submitPassword} noValidate>
          <p className="page-lead">Enter your current password to add a passkey.</p>
          <div ref={passwordRef}>
            <PasswordField
              id="current"
              label="Current password"
              autoComplete="current-password"
              value={password}
              onChange={changePassword}
              error={passwordError}
            />
          </div>
          {restart ? <ErrorBanner>{apiErrorMessage(restart.error, "passkeys")}</ErrorBanner> : null}
          {startBanner ? <ErrorBanner>{startBanner}</ErrorBanner> : null}
          <Button type="submit" loading={start.isPending} incomplete={password.length === 0}>
            Continue
          </Button>
        </form>
      )}
    </section>
  )
}
