import type { AvatarStorage } from "../../shared/avatar-storage"
import type { ProfileEventData } from "../../shared/profile-events"
import type { UserProfile } from "../domain/user"

// The GET /v1/users/me body, also the live event data. The avatar URL is the public base URL plus the key; null
// without a photo or without storage (D30).
export const toProfileView = (profile: UserProfile, avatarStorage: AvatarStorage | undefined): ProfileEventData => ({
  email: profile.email,
  username: profile.username,
  fullName: profile.fullName,
  avatarUrl: profile.avatarKey === null || avatarStorage === undefined ? null : avatarStorage.publicUrl(profile.avatarKey),
})
