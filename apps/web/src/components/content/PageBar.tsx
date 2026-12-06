import type { MouseEvent } from "react"

type PageBarProps = {
  title: string
  href: string
  onBack: (event: MouseEvent<HTMLAnchorElement>) => void
}

/** A pushed page's top row: Back on the left, the page title centred on the same line. */
export const PageBar = ({ title, href, onBack }: PageBarProps) => (
  <header className="page-bar">
    <a className="back-link" href={href} onClick={onBack}>
      <span aria-hidden="true">‹ </span>Back
    </a>
    <h1 className="page-bar-title">{title}</h1>
  </header>
)
