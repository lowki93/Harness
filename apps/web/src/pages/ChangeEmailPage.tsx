import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { TextField } from "../components/field/TextField"
import type { CredentialsError } from "../services/credentials-error"
import { apiErrorMessage, credentialsMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { requestEmailChange } from "../services/requests/users"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FieldErrors {
  readonly email?: CredentialsError
  readonly password?: CredentialsError
}

type Field = keyof FieldErrors

const validate = (email: string, password: string): FieldErrors => ({
  ...(emailPattern.test(email.trim()) ? {} : { email: "invalidEmail" as const }),
  ...(password.length > 0 ? {} : { password: "missingPassword" as const }),
})

// The server answers that belong to a field show under it; everything else goes in the banner (D13).
const serverField = (error: unknown): Field | undefined => {
  if (!(error instanceof HttpError)) return undefined
  if (error.code === "email_unchanged" || error.code === "email_taken") return "email"
  return error.code === "incorrect_password" ? "password" : undefined
}

export const ChangeEmailPage = () => {
  const { startEmailChange, dropIfUnauthenticated } = useSession()
  const [values, setValues] = useState({ email: "", password: "" })
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  const mutation = useMutation({
    mutationFn: requestEmailChange,
    onSuccess: (_result, request) => {
      startEmailChange(request.newEmail)
      navigate("/account/email/verify")
    },
    onError: dropIfUnauthenticated,
  })
  const { email, password } = values

  const found = validate(email, password)
  const valid = Object.keys(found).length === 0

  const change = (field: Field, value: string) => {
    const updated = { ...values, [field]: value }
    const updatedFound = validate(updated.email, updated.password)
    setValues(updated)
    setEdited((previous) => new Set(previous).add(field))
    if (!updatedFound[field]) setShown((previous) => ({ ...previous, [field]: undefined }))
    mutation.reset()
  }

  const blur = (field: Field) => {
    if (!edited.has(field)) return
    setShown((previous) => ({ ...previous, [field]: found[field] }))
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
    mutation.mutate({ newEmail: email.trim(), currentPassword: password })
  }

  const failedField = mutation.isError ? serverField(mutation.error) : undefined
  const errorText = (field: Field) => {
    if (failedField === field) return apiErrorMessage(mutation.error, "changeEmail")
    const error = shown[field]
    return error ? credentialsMessage(error) : undefined
  }
  const bannerError = mutation.isError && failedField === undefined

  return (
    <section className="page">
      <PageBar title="Change email" href="/account/security" onBack={followLink("/account/security")} />
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField
          id="new-email"
          label="New email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(value) => change("email", value)}
          onBlur={() => blur("email")}
          error={errorText("email")}
        />
        <PasswordField
          id="current-password"
          label="Current password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => change("password", value)}
          onBlur={() => blur("password")}
          error={errorText("password")}
        />
        {bannerError ? <ErrorBanner>{apiErrorMessage(mutation.error, "changeEmail")}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending} incomplete={!valid}>
          Send code
        </Button>
      </form>
    </section>
  )
}
