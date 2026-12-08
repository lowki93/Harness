import type { ReactNode } from "react"
import { initials } from "../../services/profile-input"
import { Avatar } from "./Avatar"

interface ProfileCardProps {
  readonly email: string
  readonly username: string | null | undefined
  readonly fullName: string | null | undefined
  readonly avatarUrl: string | null | undefined
  // The profile has not arrived yet: a static placeholder for the name and username (D24, AC18).
  readonly loading?: boolean
  readonly children?: ReactNode
}

// Avatar, then full name and @username when set, then the email, which is always shown (D10).
export const ProfileCard = ({ email, username, fullName, avatarUrl, loading = false, children }: ProfileCardProps) =>
  loading ? (
    <div className="profile-card" role="group" aria-label="Loading profile">
      <span className="avatar profile-card-placeholder" data-size="card" aria-hidden="true" />
      <div className="profile-card-info">
        <p className="sr-only">Signed in as</p>
        <span className="profile-card-bar" data-width="name" aria-hidden="true" />
        <span className="profile-card-bar" data-width="username" aria-hidden="true" />
        <p className="mono">{email}</p>
        {children}
      </div>
    </div>
  ) : (
    <div className="profile-card">
      <Avatar size="card" url={avatarUrl ?? null} initials={initials({ fullName, username, email })} />
      <div className="profile-card-info">
        <p className="sr-only">Signed in as</p>
        {fullName ? <p className="profile-card-name">{fullName}</p> : null}
        {username ? <p className="profile-card-username">{`@${username}`}</p> : null}
        <p className="mono">{email}</p>
        {children}
      </div>
    </div>
  )
