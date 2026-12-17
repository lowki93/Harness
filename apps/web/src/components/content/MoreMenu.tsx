import { type KeyboardEvent, useEffect, useRef, useState } from "react"

interface MoreMenuItem {
  readonly label: string
  readonly destructive?: boolean
  readonly onSelect: () => void
}

interface MoreMenuProps {
  readonly items: readonly MoreMenuItem[]
}

// A compact "⋯" button opening a menu of rare or destructive actions. Keyboard: Enter, Space or Arrow Down opens it and
// focuses the first item, Arrow keys, Home and End move, Escape closes it and focus goes back to the button; Tab closes it and moves on.
export const MoreMenu = ({ items }: MoreMenuProps) => {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const menuItems = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])

  useEffect(() => {
    if (open) menuItems()[0]?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [open])

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const buttonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    event.preventDefault()
    setOpen(true)
  }

  const menuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const entries = menuItems()
    const index = entries.findIndex((entry) => entry === document.activeElement)
    switch (event.key) {
      case "Escape":
        event.preventDefault()
        close()
        return
      case "Tab":
        setOpen(false)
        return
      case "ArrowDown":
        event.preventDefault()
        entries[(index + 1) % entries.length]?.focus()
        return
      case "ArrowUp":
        event.preventDefault()
        entries[(index - 1 + entries.length) % entries.length]?.focus()
        return
      case "Home":
        event.preventDefault()
        entries[0]?.focus()
        return
      case "End":
        event.preventDefault()
        entries[entries.length - 1]?.focus()
        return
      default:
    }
  }

  return (
    <div className="more-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="more-menu-button"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={buttonKeyDown}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open ? (
        <div className="more-menu-popup" role="menu" aria-label="More actions" ref={menuRef} onKeyDown={menuKeyDown}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className="more-menu-item"
              data-destructive={item.destructive === true ? "true" : undefined}
              onClick={() => {
                // Focus returns to the button first, so a dialog opened by the item hands focus back to it on close.
                buttonRef.current?.focus()
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
