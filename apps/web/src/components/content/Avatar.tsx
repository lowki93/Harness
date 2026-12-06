import { useState } from "react"

interface AvatarProps {
  // card: 56 px (ProfileCard); page: 72 px (Profile page).
  readonly size: "card" | "page"
  readonly url: string | null
  readonly initials: string
}

// The photo cropped to a circle, or the initials; either way one image labelled "Profile photo" (AC31).
export const Avatar = ({ size, url, initials }: AvatarProps) => {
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
