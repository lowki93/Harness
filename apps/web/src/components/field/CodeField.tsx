import { useState } from "react"
import { FieldError } from "./FieldError"
import { FieldHint } from "./FieldHint"

export const codeLength = 6

interface CodeFieldProps {
  readonly id: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly hint?: string | undefined
  readonly error?: string | undefined
  readonly disabled?: boolean | undefined
  readonly autoFocus?: boolean | undefined
}

const boxIndexes = Array.from({ length: codeLength }, (_, index) => index)

// Six boxes drawn over one real input (D18): the input carries autofill, paste, the keyboard and the accessible name.
export const CodeField = ({ id, value, onChange, hint, error, disabled, autoFocus }: CodeFieldProps) => {
  const [focused, setFocused] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  // The error replaces the hint, as in the mockup.
  const visibleHint = error ? undefined : hint
  const describedBy = error ? errorId : visibleHint ? hintId : undefined
  const activeIndex = focused && !disabled && value.length < codeLength ? value.length : -1

  return (
    <div className="field">
      <div className="code-field">
        <div className="code-boxes" aria-hidden="true">
          {boxIndexes.map((index) => (
            <div
              key={index}
              className="code-box"
              data-active={index === activeIndex}
              data-invalid={error !== undefined}
              data-disabled={disabled === true}
            >
              {value[index]}
            </div>
          ))}
        </div>
        <input
          id={id}
          className="code-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="Verification code"
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, codeLength))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={error !== undefined}
          aria-describedby={describedBy}
        />
      </div>
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
      {visibleHint ? <FieldHint id={hintId}>{visibleHint}</FieldHint> : null}
    </div>
  )
}
