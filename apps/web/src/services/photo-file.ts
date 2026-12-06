export const maxPhotoBytes = 5 * 1024 * 1024

const photoTypes = ["image/jpeg", "image/png", "image/webp"] as const

export type PhotoType = (typeof photoTypes)[number]
export type PhotoError = "photoType" | "photoSize"

export interface PhotoUpload {
  readonly contentType: PhotoType
  readonly contentLength: number
}

const isPhotoType = (value: string): value is PhotoType => photoTypes.some((type) => type === value)

// Checks the picked file locally (AC17): the declared type and the size, before any request.
export const validatePhoto = (file: File): PhotoUpload | PhotoError => {
  if (!isPhotoType(file.type)) return "photoType"
  if (file.size < 1 || file.size > maxPhotoBytes) return "photoSize"
  return { contentType: file.type, contentLength: file.size }
}
