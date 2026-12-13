import { useState } from "react"
import { Spinner } from "../control/Spinner"

interface AvatarProps {
  // tab: 20 px (TopNavigation); card: 56 px (ProfileCard); page: 88 px (Profile page).
  readonly size: "tab" | "card" | "page"
  readonly url: string | null
  readonly initials: string
  // An upload is in progress: a spinner covers the avatar (AC18).
  readonly busy?: boolean
}

// The photo cropped to a circle, or the initials; either way one image labelled "Profile photo" (AC31).
const AvatarImage = ({ size, url, initials }: Omit<AvatarProps, "busy">) => {
  const [failedUrl, setFailedUrl] = useState<string>()
  if (url !== null && url !== failedUrl) {
    return <img className="avatar" data-size={size} src={url} alt="Profile photo" onError={() => setFailedUrl(url)} />
  }
  return (
    <div className="avatar" data-size={size} role="img" aria-label="Profile photo">
      <span aria-hidden="true">{initials}</span>
    </div>
  )
}

export const Avatar = ({ busy = false, ...props }: AvatarProps) =>
  busy ? (
    <span className="avatar-frame" data-size={props.size}>
      <AvatarImage {...props} />
      <span className="avatar-busy">
        <Spinner />
      </span>
    </span>
  ) : (
    <AvatarImage {...props} />
  )
