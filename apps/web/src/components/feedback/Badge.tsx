interface BadgeProps {
  readonly count: number
}

// The unread count: hidden at 0, "99+" above 99. Decorative: the count is read through the tab's name.
export const Badge = ({ count }: BadgeProps) =>
  count > 0 ? (
    <span className="badge" aria-hidden="true">
      {count > 99 ? "99+" : count}
    </span>
  ) : null
