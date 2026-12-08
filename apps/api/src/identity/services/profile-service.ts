import type { AvatarStorage } from "../../shared/avatar-storage"
import { logInfo } from "../../shared/log"
import { type ProfileEvents, noProfileEvents, publishProfile } from "../../shared/profile-events"
import type { UserProfile } from "../domain/user"
import type { UserRepository } from "../repositories/user-repository"
import { toProfileView } from "./profile-view"

export interface ProfileServiceDependencies {
  readonly users: UserRepository
  // For the avatar URL of the published profile.
  readonly avatarStorage?: AvatarStorage
  readonly profileEvents?: ProfileEvents
}

// A reserved name is answered like a taken one (D11), so the list is never revealed.
const reservedUsernames: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "root",
  "system",
  "support",
  "help",
  "security",
  "staff",
  "moderator",
  "official",
  "harness",
  "api",
  "www",
  "me",
  "null",
  "undefined",
])

const usernamePattern = /^[a-z0-9_-]{3,20}$/
const maxFullNameLength = 50

type Normalised =
  | { readonly ok: true; readonly value: string | null }
  | { readonly ok: false; readonly reason: "invalid" | "taken" }

// Null or blank clears the field.
const blankToNull = (raw: string | null) => {
  const trimmed = raw?.trim() ?? ""
  return trimmed === "" ? null : trimmed
}

const normaliseUsername = (raw: string | null): Normalised => {
  const trimmed = blankToNull(raw)
  if (trimmed === null) return { ok: true, value: null }
  const username = trimmed.toLowerCase()
  // Checked before the format, so a short reserved name such as "me" is answered like a taken one (AC4).
  if (reservedUsernames.has(username)) return { ok: false, reason: "taken" }
  return usernamePattern.test(username) ? { ok: true, value: username } : { ok: false, reason: "invalid" }
}

const normaliseFullName = (raw: string | null): Normalised => {
  const fullName = blankToNull(raw)
  if (fullName === null) return { ok: true, value: null }
  // Code points, not UTF-16 units, so an emoji or a rare character counts once.
  return [...fullName].length <= maxFullNameLength ? { ok: true, value: fullName } : { ok: false, reason: "invalid" }
}

export type UpdateProfileResult =
  | { readonly ok: true; readonly profile: UserProfile }
  | { readonly ok: false; readonly code: "invalid_input" }
  | { readonly ok: false; readonly code: "username_taken" }
  | { readonly ok: false; readonly code: "unauthenticated" }

export const createProfileService = ({ users, avatarStorage, profileEvents = noProfileEvents }: ProfileServiceDependencies) => ({
  // Both fields are replaced together: one invalid field saves neither (AC13).
  update: async ({
    userId,
    username,
    fullName,
  }: {
    userId: string
    username: string | null
    fullName: string | null
  }): Promise<UpdateProfileResult> => {
    const normalisedUsername = normaliseUsername(username)
    const normalisedFullName = normaliseFullName(fullName)
    // A broken field wins over a reserved name: nothing is saved either way.
    if (!normalisedFullName.ok || (!normalisedUsername.ok && normalisedUsername.reason === "invalid")) {
      return { ok: false, code: "invalid_input" }
    }
    if (!normalisedUsername.ok) return { ok: false, code: "username_taken" }
    const result = await users.updateProfile({
      id: userId,
      username: normalisedUsername.value,
      fullName: normalisedFullName.value,
    })
    if (result === "username_taken") return { ok: false, code: "username_taken" }
    if (result === undefined) return { ok: false, code: "unauthenticated" }
    logInfo("profile_updated", { user_id: userId })
    await publishProfile(profileEvents, userId, toProfileView(result, avatarStorage))
    return { ok: true, profile: result }
  },
})

export type ProfileService = ReturnType<typeof createProfileService>
