import { describe, expect, test } from "vitest"
import { maxPhotoBytes, validatePhoto } from "../../src/services/photo-file"

const fileOf = (type: string, size: number) => {
  const file = new File(["x"], "photo", { type })
  Object.defineProperty(file, "size", { value: size })
  return file
}

describe("validatePhoto", () => {
  test.each(["image/jpeg", "image/png", "image/webp"])("accepts %s", (type) => {
    expect(validatePhoto(fileOf(type, 1000))).toEqual({ contentType: type, contentLength: 1000 })
  })

  test("accepts a file of exactly 5 MB", () => {
    expect(maxPhotoBytes).toBe(5 * 1024 * 1024)
    expect(validatePhoto(fileOf("image/png", 5 * 1024 * 1024))).toMatchObject({ contentLength: 5 * 1024 * 1024 })
  })

  test.each(["image/heic", "image/gif", "application/pdf", ""])("rejects the type %j", (type) => {
    expect(validatePhoto(fileOf(type, 1000))).toBe("photoType")
  })

  test("rejects a file over 5 MB", () => {
    expect(validatePhoto(fileOf("image/jpeg", 5 * 1024 * 1024 + 1))).toBe("photoSize")
  })

  test("rejects an empty file", () => {
    expect(validatePhoto(fileOf("image/jpeg", 0))).toBe("photoSize")
  })
})
