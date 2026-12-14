interface PlaceholderProps {
  readonly shape: "bar" | "circle" | "tile" | "pill"
  // The caller sizes it (width, height) from its own class; the component never sizes itself.
  readonly className?: string
}

// A static loading block in the border colour, shaped like the content it stands for. Hidden from assistive
// technology: the caller labels the whole placeholder once (ADR 0030 D24, ADR 0036).
export const Placeholder = ({ shape, className }: PlaceholderProps) => (
  <span className={className ? `placeholder ${className}` : "placeholder"} data-shape={shape} aria-hidden="true" />
)
