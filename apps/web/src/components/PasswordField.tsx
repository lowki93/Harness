import { useState } from "react"

interface PasswordFieldProps {
  readonly id: string
  readonly label: string
  readonly autoComplete: "current-password" | "new-password"
  readonly value: string
  readonly onChange: (value: string) => void
  readonly error?: string | undefined
}

export const PasswordField = ({ id, label, autoComplete, value, onChange, error }: PasswordFieldProps) => {
  const [visible, setVisible] = useState(false)
  const errorId = `${id}-error`

  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
      />
      <button type="button" onClick={() => setVisible(!visible)}>
        {visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
      </button>
      {error ? (
        <p id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
