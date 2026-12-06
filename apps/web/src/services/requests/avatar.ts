import type { PhotoUpload } from "../photo-file"
import { apiClient } from "../api"
import { HttpError, TransportError, unwrap, unwrapNoContent } from "./errors"

// The one hand-written fetch in the web app (D28): the presigned URL points at the storage host, not the API,
// so it cannot go through `apiClient`, and it must never carry the session cookie.
const putToStorage = async (uploadUrl: string, file: File, contentType: string) => {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
    credentials: "omit",
  }).catch((cause: unknown) => {
    throw new TransportError(cause)
  })
  if (!response.ok) throw new HttpError(response.status)
}

// Presign, put the bytes to storage, then confirm: only the confirmed profile carries the new avatar (D13).
export const uploadAvatar = async (file: File, upload: PhotoUpload) => {
  const { uploadUrl, key } = await unwrap(apiClient.POST("/v1/users/me/avatar/upload", { body: upload }))
  await putToStorage(uploadUrl, file, upload.contentType)
  return unwrap(apiClient.PUT("/v1/users/me/avatar", { body: { key } }))
}

export const removeAvatar = () => unwrapNoContent(apiClient.DELETE("/v1/users/me/avatar"))
