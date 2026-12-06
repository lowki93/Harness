import { AwsClient } from "aws4fetch"

import { AvatarStorageError, type AvatarStorage } from "./avatar-storage"
import type { R2Config } from "./config"

const xmlText = (value: string) =>
  value.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&")

// S3 dates look like 20260101T000000Z.
const awsDate = (date: Date) => date.toISOString().replace(/[:-]|\.\d{3}/g, "")

// AvatarStorage over R2's S3-compatible API (D20): SigV4 through aws4fetch, same code on Bun and Workers.
// Errors say what failed, never which key or URL: the key is the capability to read the photo.
export const createR2AvatarStorage = (
  config: R2Config,
  options: { readonly fetch?: typeof fetch; readonly now?: () => Date } = {},
): AvatarStorage => {
  const { fetch: send = (...args: Parameters<typeof fetch>) => fetch(...args), now = () => new Date() } = options
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  })
  const bucketUrl = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}`
  const objectUrl = (key: string) => `${bucketUrl}/${key.split("/").map(encodeURIComponent).join("/")}`

  const call = async (url: string, method: string) => {
    try {
      return await send(await client.sign(url, { method, aws: { datetime: awsDate(now()) } }))
    } catch {
      throw new AvatarStorageError(`R2 ${method} request failed`)
    }
  }
  const failed = (method: string, response: Response) =>
    new AvatarStorageError(`R2 ${method} answered ${response.status}`)

  return {
    presignUpload: async ({ key, contentType, contentLength, expiresInSeconds }) => {
      const url = new URL(objectUrl(key))
      url.searchParams.set("X-Amz-Expires", String(expiresInSeconds))
      const issuedAt = now()
      const signed = await client.sign(url.toString(), {
        method: "PUT",
        headers: { "Content-Type": contentType, "Content-Length": String(contentLength) },
        // allHeaders: aws4fetch leaves Content-Type and Content-Length unsigned by default.
        aws: { signQuery: true, allHeaders: true, datetime: awsDate(issuedAt) },
      })
      return { url: signed.url, expiresAt: new Date(issuedAt.getTime() + expiresInSeconds * 1000) }
    },

    head: async (key) => {
      const response = await call(objectUrl(key), "HEAD")
      if (response.status === 404) return undefined
      if (!response.ok) throw failed("HEAD", response)
      return {
        contentType: response.headers.get("content-type") ?? undefined,
        contentLength: Number(response.headers.get("content-length") ?? "0"),
      }
    },

    list: async (prefix) => {
      const keys: string[] = []
      let token: string | undefined
      do {
        const url = new URL(bucketUrl)
        url.searchParams.set("list-type", "2")
        url.searchParams.set("prefix", prefix)
        if (token !== undefined) url.searchParams.set("continuation-token", token)
        const response = await call(url.toString(), "GET")
        if (!response.ok) throw failed("GET", response)
        const body = await response.text()
        for (const match of body.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(xmlText(match[1] ?? ""))
        const next = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(body)?.[1]
        token = /<IsTruncated>true<\/IsTruncated>/.test(body) && next !== undefined ? xmlText(next) : undefined
      } while (token !== undefined)
      return keys
    },

    delete: async (key) => {
      const response = await call(objectUrl(key), "DELETE")
      if (!response.ok && response.status !== 404) throw failed("DELETE", response)
    },

    publicUrl: (key) => `${config.publicBaseUrl}/${key}`,
  }
}
