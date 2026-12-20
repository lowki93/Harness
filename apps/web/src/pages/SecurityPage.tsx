import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useId, useRef, useState } from "react"
import { ConfirmDialog } from "../components/content/ConfirmDialog"
import { PageBar } from "../components/content/PageBar"
import { PasskeyRow, PasskeyRowPlaceholder } from "../components/content/PasskeyRow"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { PasswordField } from "../components/field/PasswordField"
import { apiErrorMessage, credentialsMessage, passkeyLimitMessage } from "../services/messages"
import { HttpError } from "../services/requests/errors"
import { fetchPasskeys, passkeysKey, removePasskey } from "../services/requests/passkeys"
import { followLink, navigate } from "../services/router"
import { useSession } from "../services/session"

interface Removing {
  readonly id: string
  readonly name: string
  // Removing the last passkey turns two-factor authentication off (AC14).
  readonly last: boolean
}

const isIncorrectPassword = (error: unknown) => error instanceof HttpError && error.code === "incorrect_password"
const isUnauthenticated = (error: unknown) => error instanceof HttpError && error.status === 401

// The add page hands over the name of the passkey it just saved in the history state; read once.
const addedPasskey = () => {
  const state: unknown = window.history.state
  return typeof state === "object" && state !== null && "passkeyAdded" in state && typeof state.passkeyAdded === "string"
    ? state.passkeyAdded
    : undefined
}

export const SecurityPage = () => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  // Not kept once the page is left, so another user never sees this list.
  const list = useQuery({ queryKey: passkeysKey, queryFn: fetchPasskeys, gcTime: 0 })
  const [removing, setRemoving] = useState<Removing>()
  const [password, setPassword] = useState("")
  const [missing, setMissing] = useState(false)
  // The live region is always mounted and filled after mount, so screen readers announce the change.
  const [result, setResult] = useState<string>()
  const statusRef = useRef<HTMLParagraphElement>(null)
  const limitId = useId()

  useEffect(() => {
    const name = addedPasskey()
    if (name === undefined) return
    window.history.replaceState(null, "", window.location.pathname)
    setResult(`Passkey “${name}” added.`)
  }, [])

  // The control that was focused is gone after a removal: focus the status, a stable target that also reads the result.
  useEffect(() => {
    if (result) statusRef.current?.focus()
  }, [result])

  useEffect(() => {
    if (list.error) dropIfUnauthenticated(list.error)
  }, [list.error, dropIfUnauthenticated])

  const remove = useMutation({
    mutationFn: (input: { readonly id: string; readonly currentPassword: string; readonly last: boolean }) => removePasskey(input),
    onSuccess: (_, { last }) => {
      setRemoving(undefined)
      setResult(last ? "Passkey removed. Two-factor authentication is off." : "Passkey removed.")
      return queryClient.invalidateQueries({ queryKey: passkeysKey })
    },
    onError: dropIfUnauthenticated,
  })

  const open = (target: Removing) => {
    setResult(undefined)
    setPassword("")
    setMissing(false)
    remove.reset()
    setRemoving(target)
  }

  const close = () => {
    setRemoving(undefined)
    remove.reset()
  }

  const change = (value: string) => {
    setPassword(value)
    if (value.length > 0) setMissing(false)
    remove.reset()
  }

  const confirm = () => {
    if (!removing || remove.isPending) return
    if (password.length === 0) {
      setMissing(true)
      return
    }
    remove.mutate({ id: removing.id, currentPassword: password, last: removing.last })
  }

  const passkeys = list.data?.passkeys ?? []
  const limit = list.data?.limit ?? 10
  const atLimit = passkeys.length >= limit
  const incorrect = remove.isError && isIncorrectPassword(remove.error)
  const fieldError = incorrect ? apiErrorMessage(remove.error, "passkeys") : missing ? credentialsMessage("missingPassword") : undefined
  const dialogError = remove.isError && !incorrect && !isUnauthenticated(remove.error)

  return (
    <section className="page">
      <PageBar title="Sign-in & security" href="/settings" onBack={followLink("/settings")} />
      <Button variant="secondary" onClick={() => navigate("/account/email")}>
        Change email
      </Button>
      <Button variant="secondary" onClick={() => navigate("/account/password")}>
        Change password
      </Button>
      <Button variant="secondary" onClick={() => navigate("/account/devices")}>
        Devices
      </Button>
      <section className="passkey-section" aria-labelledby="passkeys-title">
        <h2 id="passkeys-title" className="passkey-section-title">
          Passkeys
        </h2>
        {list.error && !isUnauthenticated(list.error) ? <ErrorBanner>{apiErrorMessage(list.error, "passkeys")}</ErrorBanner> : null}
        {list.isPending ? (
          <div aria-busy="true">
            <p className="sr-only" role="status">
              Loading passkeys
            </p>
            <ul className="device-list" aria-hidden="true">
              {[0, 1].map((index) => (
                <PasskeyRowPlaceholder key={index} />
              ))}
            </ul>
          </div>
        ) : null}
        {list.data ? (
          <>
            <p className="page-hint">
              {passkeys.length > 0 ? "Two-factor authentication is on." : "Two-factor authentication is off. Add a passkey to turn it on."}
            </p>
            {passkeys.length > 0 ? (
              <ul className="device-list" role="list" aria-label="Passkeys">
                {passkeys.map((passkey) => (
                  <PasskeyRow
                    key={passkey.id}
                    name={passkey.name}
                    createdAt={passkey.createdAt}
                    lastUsedAt={passkey.lastUsedAt}
                    onRemove={() => open({ id: passkey.id, name: passkey.name, last: passkeys.length === 1 })}
                  />
                ))}
              </ul>
            ) : null}
            <Button
              variant="secondary"
              disabled={atLimit}
              aria-describedby={atLimit ? limitId : undefined}
              onClick={() => navigate("/account/passkeys/new")}
            >
              Add a passkey
            </Button>
            {atLimit ? (
              <p id={limitId} className="page-hint">
                {passkeyLimitMessage(limit)}
              </p>
            ) : null}
          </>
        ) : null}
        <p ref={statusRef} className="account-status" role="status" tabIndex={-1}>
          {result}
        </p>
      </section>
      <div className="page-danger">
        <Button variant="danger" onClick={() => navigate("/account/delete")}>
          Delete account
        </Button>
      </div>
      {removing ? (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          description={
            removing.last
              ? "This is your last passkey: two-factor authentication will be turned off. Enter your current password to remove it."
              : "Enter your current password to remove this passkey."
          }
          cancelLabel="Cancel"
          confirmLabel="Remove"
          loading={remove.isPending}
          onCancel={close}
          onConfirm={confirm}
        >
          <PasswordField
            id="remove-passkey-password"
            label="Current password"
            autoComplete="current-password"
            value={password}
            onChange={change}
            error={fieldError}
          />
          {dialogError ? <ErrorBanner>{apiErrorMessage(remove.error, "passkeys")}</ErrorBanner> : null}
        </ConfirmDialog>
      ) : null}
    </section>
  )
}
