import {
  type AvatarContentType,
  AvatarMaxBytes,
  AvatarContentTypes,
  type AvatarStorage,
  AvatarStorageError,
  avatarPrefix,
  purgeAvatarPrefix,
} from "../../shared/avatar-storage"
import { logError, logInfo } from "../../shared/log"
import { type ProfileEvents, noProfileEvents, publishProfile } from "../../shared/profile-events"
import type { Background } from "../../shared/request-pool"
import type { UserProfile } from "../domain/user"
import type { UserRepository } from "../repositories/user-repository"
import { toProfileView } from "./profile-view"
import { createAvatarUploadThrottle } from "./throttle"

export interface AvatarServiceDependencies {
  readonly users: UserRepository
  readonly now: () => Date
  // Absent when photo storage is unavailable: every avatar operation then answers storage_unavailable (D30).
  readonly avatarStorage?: AvatarStorage
  // Runs the purge after the response (waitUntil on the Worker).
  readonly background?: Background
  readonly profileEvents?: ProfileEvents
}

const UPLOAD_URL_LIFETIME_SECONDS = 300

const extensions: Record<AvatarContentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

// The shape of a key this service issued: the caller's prefix, one file name, an allowed extension.
const keyShape = (userId: string) =>
  new RegExp(`^${avatarPrefix(userId).replaceAll(/[.*+?^${}()|[\]\\/]/g, "\\$&")}[A-Za-z0-9-]+\\.(jpg|png|webp)$`)

export type RequestUploadResult =
  | { readonly ok: true; readonly uploadUrl: string; readonly key: string; readonly expiresAt: Date }
  | { readonly ok: false; readonly code: "too_many_attempts" }
  | { readonly ok: false; readonly code: "storage_unavailable" }

export type ConfirmResult =
  | { readonly ok: true; readonly profile: UserProfile }
  | { readonly ok: false; readonly code: "avatar_not_uploaded" }
  | { readonly ok: false; readonly code: "storage_unavailable" }
  | { readonly ok: false; readonly code: "unauthenticated" }

export type RemoveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: "storage_unavailable" }
  | { readonly ok: false; readonly code: "unauthenticated" }

export const createAvatarService = ({
  users,
  now,
  avatarStorage,
  background = () => {},
  profileEvents = noProfileEvents,
}: AvatarServiceDependencies) => {
  const uploadThrottle = createAvatarUploadThrottle(now)

  // Best effort (D25): the response never waits for it and a failure is logged by id for a later cleanup.
  const purge = (storage: AvatarStorage, userId: string, keep?: string) => {
    background(
      purgeAvatarPrefix(storage, userId, keep).catch((error: unknown) => {
        logError("avatar_cleanup_failed", error, { user_id: userId })
      }),
    )
  }

  return {
    // Hands out a presigned PUT for a key under the caller's prefix; the type and size are signed into it (D18).
    requestUpload: async ({
      userId,
      contentType,
      contentLength,
    }: {
      readonly userId: string
      readonly contentType: AvatarContentType
      readonly contentLength: number
    }): Promise<RequestUploadResult> => {
      if (avatarStorage === undefined) return { ok: false, code: "storage_unavailable" }
      if (uploadThrottle.isBlocked(userId)) {
        logInfo("avatar_throttled", { user_id: userId })
        return { ok: false, code: "too_many_attempts" }
      }
      uploadThrottle.record(userId)
      const key = `${avatarPrefix(userId)}${crypto.randomUUID()}.${extensions[contentType]}`
      const presigned = await avatarStorage.presignUpload({
        key,
        contentType,
        contentLength,
        expiresInSeconds: UPLOAD_URL_LIFETIME_SECONDS,
      })
      logInfo("avatar_upload_requested", { user_id: userId })
      return { ok: true, uploadUrl: presigned.url, key, expiresAt: presigned.expiresAt }
    },

    // The client claims it uploaded `key`: trust only what the store shows (D25), then switch and purge the rest.
    confirm: async ({ userId, key }: { readonly userId: string; readonly key: string }): Promise<ConfirmResult> => {
      if (avatarStorage === undefined) return { ok: false, code: "storage_unavailable" }
      if (!keyShape(userId).test(key)) return { ok: false, code: "avatar_not_uploaded" }
      let stored
      try {
        stored = await avatarStorage.head(key)
      } catch (error) {
        if (error instanceof AvatarStorageError) return { ok: false, code: "storage_unavailable" }
        throw error
      }
      if (
        stored === undefined ||
        !(AvatarContentTypes as readonly (string | undefined)[]).includes(stored.contentType) ||
        stored.contentLength > AvatarMaxBytes
      ) {
        return { ok: false, code: "avatar_not_uploaded" }
      }
      if (!(await users.setAvatarKey({ id: userId, avatarKey: key }))) return { ok: false, code: "unauthenticated" }
      const profile = await users.findProfile(userId)
      if (profile === undefined) return { ok: false, code: "unauthenticated" }
      logInfo("avatar_set", { user_id: userId })
      await publishProfile(profileEvents, userId, toProfileView(profile, avatarStorage))
      purge(avatarStorage, userId, key)
      return { ok: true, profile }
    },

    // Idempotent: no photo is a success.
    remove: async ({ userId }: { readonly userId: string }): Promise<RemoveResult> => {
      if (avatarStorage === undefined) return { ok: false, code: "storage_unavailable" }
      if (!(await users.setAvatarKey({ id: userId, avatarKey: null }))) return { ok: false, code: "unauthenticated" }
      logInfo("avatar_removed", { user_id: userId })
      // Re-read so the event carries the profile as stored (D19).
      const profile = await users.findProfile(userId)
      if (profile !== undefined) await publishProfile(profileEvents, userId, toProfileView(profile, avatarStorage))
      purge(avatarStorage, userId)
      return { ok: true }
    },
  }
}

export type AvatarService = ReturnType<typeof createAvatarService>
