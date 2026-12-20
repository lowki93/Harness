import { Button } from "../control/Button"
import { Placeholder } from "../feedback/Placeholder"

interface PasskeyRowProps {
  readonly name: string
  readonly createdAt: string
  readonly lastUsedAt: string | null
  readonly onRemove: () => void
}

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

// One passkey: its name, when it was added and last used, and Remove. The button's name carries the passkey's name.
export const PasskeyRow = ({ name, createdAt, lastUsedAt, onRemove }: PasskeyRowProps) => {
  const added = `Added ${dayFormat.format(new Date(createdAt))}`
  const used = lastUsedAt === null ? "Never used" : `Last used ${dayFormat.format(new Date(lastUsedAt))}`
  return (
    <li className="device">
      <div className="device-info">
        <p className="device-name">{name}</p>
        <p className="device-meta">{`${added} · ${used}`}</p>
      </div>
      <Button variant="danger-link" aria-label={`Remove ${name}`} onClick={onRemove}>
        Remove
      </Button>
    </li>
  )
}

// A passkey row while the list loads: two bars. Decorative; the list wrapper carries the label.
export const PasskeyRowPlaceholder = () => (
  <li className="device">
    <div className="device-info">
      <Placeholder shape="bar" className="passkey-placeholder-bar passkey-placeholder-name" />
      <Placeholder shape="bar" className="passkey-placeholder-bar passkey-placeholder-meta" />
    </div>
  </li>
)
