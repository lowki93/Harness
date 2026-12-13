import type { ReactNode } from "react"
import { initials } from "../../services/profile-input"
import { Placeholder } from "../feedback/Placeholder"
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
      <Placeholder shape="circle" className="profile-card-placeholder" />
      <div className="profile-card-info">
        <p className="sr-only">Signed in as</p>
        <Placeholder shape="bar" className="profile-card-bar profile-card-bar-name" />
        <Placeholder shape="bar" className="profile-card-bar profile-card-bar-username" />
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
