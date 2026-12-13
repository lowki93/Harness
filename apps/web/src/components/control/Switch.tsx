interface SwitchProps {
  // The accessible name, naming the type and the channel ("New sign-in by email").
  readonly label: string
  readonly checked: boolean
  readonly disabled?: boolean
  // Asks for the opposite of the current position.
  readonly onChange: (next: boolean) => void
}

export const Switch = ({ label, checked, disabled = false, onChange }: SwitchProps) => (
  <button
    type="button"
    className="switch"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
  >
    <span className="switch-track" aria-hidden="true">
      <span className="switch-thumb" />
    </span>
  </button>
)
