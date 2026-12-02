import type { ReactNode } from "react"

interface FieldErrorProps {
  readonly id: string
  readonly children: ReactNode
}

export const FieldError = ({ id, children }: FieldErrorProps) => (
  <p id={id} className="field-error" role="alert">
    {children}
  </p>
)
