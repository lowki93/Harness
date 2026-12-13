import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import type { CredentialsError } from "../services/credentials-error"
import { apiErrorMessage, credentialsMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { changePassword } from "../services/requests/users"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

interface FieldErrors {
  readonly current?: CredentialsError
  readonly next?: CredentialsError
  readonly confirmation?: CredentialsError
}

type Field = keyof FieldErrors

const validate = (current: string, next: string, confirmation: string): FieldErrors => ({
  ...(current.length > 0 ? {} : { current: "missingPassword" as const }),
  ...(next.length >= 8 && next.length <= 128 ? {} : { next: "invalidPassword" as const }),
  ...(next === confirmation ? {} : { confirmation: "passwordsDiffer" as const }),
})

const isIncorrectPassword = (error: unknown) => error instanceof HttpError && error.code === "incorrect_password"

export const ChangePasswordPage = () => {
  const { announce, dropIfUnauthenticated } = useSession()
  const [values, setValues] = useState({ current: "", next: "", confirmation: "" })
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  const mutation = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      announce("Password changed")
      navigate("/settings")
    },
    onError: dropIfUnauthenticated,
  })
  const { current, next, confirmation } = values

  const found = validate(current, next, confirmation)
  const valid = Object.keys(found).length === 0

  const change = (field: Field, value: string) => {
    const updated = { ...values, [field]: value }
    const updatedFound = validate(updated.current, updated.next, updated.confirmation)
    setValues(updated)
    setEdited((previous) => new Set(previous).add(field))
    if (!updatedFound[field]) setShown((previous) => ({ ...previous, [field]: undefined }))
    mutation.reset()
  }

  const blur = (field: Field) => {
    if (!edited.has(field)) return
    setShown((previous) => ({
      ...previous,
      [field]: found[field],
      // The confirmation depends on the new password, refresh it once that is left (ADR-0020).
      ...(field === "next" && edited.has("confirmation") ? { confirmation: found.confirmation } : {}),
    }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending) return
    mutation.reset()
    if (!valid) {
      setEdited(new Set<Field>(["current", "next", "confirmation"]))
      setShown(found)
      return
    }
    mutation.mutate({ currentPassword: current, newPassword: next })
  }

  const errorText = (field: Field) => {
    const error = shown[field]
    return error ? credentialsMessage(error) : undefined
  }

  const incorrect = mutation.isError && isIncorrectPassword(mutation.error)
  const currentError = incorrect ? apiErrorMessage(mutation.error, "changePassword") : errorText("current")
  const bannerError = mutation.isError && !incorrect

  return (
    <section className="page">
      <PageBar title="Change password" href="/account/security" onBack={followLink("/account/security")} />
      <form className="page-form" onSubmit={submit} noValidate>
        <PasswordField
          id="current"
          label="Current password"
          autoComplete="current-password"
          value={current}
          onChange={(value) => change("current", value)}
          onBlur={() => blur("current")}
          error={currentError}
        />
        <PasswordField
          id="new"
          label="New password"
          autoComplete="new-password"
          value={next}
          onChange={(value) => change("next", value)}
          onBlur={() => blur("next")}
          hint="8 to 128 characters"
          error={errorText("next")}
        />
        <PasswordField
          id="confirmation"
          label="Confirm new password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(value) => change("confirmation", value)}
          onBlur={() => blur("confirmation")}
          error={errorText("confirmation")}
        />
        {bannerError ? <ErrorBanner>{apiErrorMessage(mutation.error, "changePassword")}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending} incomplete={!valid}>
          Change password
        </Button>
      </form>
    </section>
  )
}
