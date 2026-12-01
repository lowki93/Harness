import type { ButtonHTMLAttributes } from "react"
import { Spinner } from "./Spinner"

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  readonly variant?: "primary" | "secondary"
  readonly loading?: boolean
  readonly type?: "button" | "submit"
}

export const Button = ({ variant = "primary", loading = false, type = "button", disabled, children, ...rest }: ButtonProps) => (
  <button {...rest} type={type} data-variant={variant} disabled={disabled === true || loading} aria-busy={loading}>
    {loading ? <Spinner /> : null}
    <span>{children}</span>
  </button>
)
