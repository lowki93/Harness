import type { ReactNode } from "react"

interface FieldHintProps {
  readonly id: string
  readonly children: ReactNode
}

export const FieldHint = ({ id, children }: FieldHintProps) => (
  <p id={id} className="field-hint">
    {children}
  </p>
)
