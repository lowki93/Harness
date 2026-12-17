import type { ReactNode } from "react"

interface ErrorBannerProps {
  readonly children: ReactNode
  // An action that belongs to the error, such as Retry.
  readonly action?: ReactNode
}

export const ErrorBanner = ({ children, action }: ErrorBannerProps) => (
  <div className="error-banner" role="alert">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
    <span>{children}</span>
    {action}
  </div>
)
