import { AvatarStorageError, type AvatarStorage, type StoredObject } from "../../../src/shared/avatar-storage"

// In-memory AvatarStorage for service and route tests. `failWith` makes list and delete throw, as an R2 outage would.
export const createInMemoryAvatarStorage = (
  options: { readonly publicBaseUrl?: string; readonly now?: () => Date } = {},
) => {
  const { publicBaseUrl = "https://media.test", now = () => new Date() } = options
  const objects = new Map<string, StoredObject>()
  const deleted: string[] = []
  let failure: Error | undefined

  const guard = () => {
    if (failure !== undefined) throw failure
  }

  const storage: AvatarStorage = {
    presignUpload: async ({ key, contentType, contentLength, expiresInSeconds }) => {
      const expiresAt = new Date(now().getTime() + expiresInSeconds * 1000)
      return {
        url: `https://upload.test/${key}?type=${encodeURIComponent(contentType)}&length=${contentLength}&expires=${expiresInSeconds}`,
        expiresAt,
      }
    },
    head: async (key) => {
      guard()
      return objects.get(key)
    },
    list: async (prefix) => {
      guard()
      return [...objects.keys()].filter((key) => key.startsWith(prefix)).sort()
    },
    delete: async (key) => {
      guard()
      objects.delete(key)
      deleted.push(key)
    },
    publicUrl: (key) => `${publicBaseUrl}/${key}`,
  }

  return {
    storage,
    objects,
    deleted,
    put: (key: string, object: StoredObject = { contentType: "image/jpeg", contentLength: 1024 }) => {
      objects.set(key, object)
    },
    failWith: (error: Error = new AvatarStorageError("storage down")) => {
      failure = error
    },
  }
}
