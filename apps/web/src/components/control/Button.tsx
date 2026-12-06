import type { ButtonHTMLAttributes } from "react"
import { Spinner } from "./Spinner"

interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> {
  readonly variant?: "primary" | "secondary" | "danger" | "accent-link" | "danger-link"
  readonly loading?: boolean
  // Looks and announces as disabled but stays focusable; a submit click still reaches the form so it can show what is missing.
  readonly incomplete?: boolean
  readonly type?: "button" | "submit"
}

// While busy the button stays focusable (aria-disabled, not disabled) so keyboard focus is not lost; clicks are ignored.
export const Button = ({
  variant = "primary",
  loading = false,
  incomplete = false,
  type = "button",
  disabled,
  onClick,
  children,
  ...rest
}: ButtonProps) => {
  const inactive = disabled === true || loading
  const looksDisabled = inactive || incomplete
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      disabled={disabled === true}
      aria-disabled={looksDisabled}
      aria-busy={loading}
      onClick={(event) => {
        if (inactive) event.preventDefault()
        else if (!incomplete) onClick?.(event)
      }}
    >
      {loading ? <Spinner /> : null}
      <span>{children}</span>
    </button>
  )
}
