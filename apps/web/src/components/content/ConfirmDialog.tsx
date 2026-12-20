import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from "react"
import { Button } from "../control/Button"

interface ConfirmDialogProps {
  readonly title: string
  readonly description: string
  readonly cancelLabel: string
  readonly confirmLabel: string
  readonly loading?: boolean
  // A field or message between the description and the actions (the current password to confirm with).
  readonly children?: ReactNode
  readonly onCancel: () => void
  readonly onConfirm: () => void
}

const focusable = "input:not(:disabled), button:not(:disabled)"

// A modal over a scrim: focus moves to its first field (Cancel when it has none) on open and back to the opener on close,
// Tab stays inside, Escape cancels, Enter in a field confirms.
export const ConfirmDialog = ({ title, description, cancelLabel, confirmLabel, loading = false, children, onCancel, onConfirm }: ConfirmDialogProps) => {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    dialogRef.current?.querySelector<HTMLElement>(children ? "input" : "button")?.focus()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation()
      if (!loading) onCancel()
      return
    }
    if (event.key !== "Tab") return
    const controls = dialogRef.current?.querySelectorAll<HTMLElement>(focusable)
    const first = controls?.[0]
    const last = controls?.[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!loading) onConfirm()
  }

  return (
    <div className="dialog-scrim">
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={keyDown}
      >
        <h2 id={titleId} className="dialog-title">
          {title}
        </h2>
        <p id={descriptionId} className="dialog-description">
          {description}
        </p>
        <form className="dialog-form" onSubmit={submit} noValidate>
          {children}
          <div className="dialog-actions">
            <Button variant="secondary" disabled={loading} onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button type="submit" variant="danger" loading={loading}>
              {confirmLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
