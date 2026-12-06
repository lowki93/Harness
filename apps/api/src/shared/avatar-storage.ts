export const AvatarContentTypes = ["image/jpeg", "image/png", "image/webp"] as const
export type AvatarContentType = (typeof AvatarContentTypes)[number]
export const AvatarMaxBytes = 5 * 1024 * 1024

export interface StoredObject {
  readonly contentType: string | undefined
  readonly contentLength: number
}

// Transport failure or a non-2xx answer from the store. The message never carries a key or a URL.
export class AvatarStorageError extends Error {}

// The photo store seam (D29): the R2 adapter in production, an in-memory fake in tests.
export interface AvatarStorage {
  readonly presignUpload: (input: {
    readonly key: string
    readonly contentType: AvatarContentType
    readonly contentLength: number
    readonly expiresInSeconds: number
  }) => Promise<{ readonly url: string; readonly expiresAt: Date }>
  // undefined when the object does not exist.
  readonly head: (key: string) => Promise<StoredObject | undefined>
  // Every key under the prefix, following continuation.
  readonly list: (prefix: string) => Promise<readonly string[]>
  // A missing object counts as deleted.
  readonly delete: (key: string) => Promise<void>
  // AVATAR_PUBLIC_BASE_URL + "/" + key
  readonly publicUrl: (key: string) => string
}

export const avatarPrefix = (userId: string) => `avatars/${userId}/`

// Deletes every object under the user's prefix except `keep` (D25): the old photo and abandoned uploads go, the current one stays.
export const purgeAvatarPrefix = async (storage: AvatarStorage, userId: string, keep?: string) => {
  for (const key of await storage.list(avatarPrefix(userId))) {
    if (key !== keep) await storage.delete(key)
  }
}
