// Fake `fetch` standing in for the R2 S3 API; tests inject it through the adapter's `fetch` option.
export interface FakeR2Object {
  readonly contentType?: string
  readonly contentLength: number
}

export type FakeR2Failure = { readonly kind: "status"; readonly status: number } | { readonly kind: "network" }

export interface FakeR2Call {
  readonly url: URL
  readonly method: string
  readonly headers: Headers
}

export const createFakeR2Fetch = (
  options: {
    readonly bucket: string
    readonly objects?: Readonly<Record<string, FakeR2Object>>
    // ListObjectsV2 answers this many keys per page, with a continuation token.
    readonly pageSize?: number
    readonly failure?: FakeR2Failure
  },
) => {
  const objects = new Map(Object.entries(options.objects ?? {}))
  const calls: FakeR2Call[] = []
  const pageSize = options.pageSize ?? 1000

  const list = (url: URL) => {
    const prefix = url.searchParams.get("prefix") ?? ""
    const start = Number(url.searchParams.get("continuation-token") ?? "0")
    const keys = [...objects.keys()].filter((key) => key.startsWith(prefix)).sort()
    const page = keys.slice(start, start + pageSize)
    const truncated = start + pageSize < keys.length
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${options.bucket}</Name><IsTruncated>${truncated}</IsTruncated>${
        truncated ? `<NextContinuationToken>${start + pageSize}</NextContinuationToken>` : ""
      }${page.map((key) => `<Contents><Key>${key}</Key></Contents>`).join("")}</ListBucketResult>`,
      { headers: { "Content-Type": "application/xml" } },
    )
  }

  const fetchFake = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const url = new URL(request.url)
    calls.push({ url, method: request.method, headers: request.headers })
    if (options.failure?.kind === "network") throw new TypeError("connect failed")
    if (options.failure?.kind === "status") return new Response("denied", { status: options.failure.status })
    const key = decodeURIComponent(url.pathname.slice(`/${options.bucket}/`.length))
    if (request.method === "GET" && url.searchParams.get("list-type") === "2") return list(url)
    if (request.method === "HEAD") {
      const object = objects.get(key)
      if (object === undefined) return new Response(null, { status: 404 })
      return new Response(null, {
        status: 200,
        headers: {
          ...(object.contentType === undefined ? {} : { "Content-Type": object.contentType }),
          "Content-Length": String(object.contentLength),
        },
      })
    }
    if (request.method === "DELETE") {
      return objects.delete(key) ? new Response(null, { status: 204 }) : new Response(null, { status: 404 })
    }
    return new Response("unexpected", { status: 400 })
  }
  return { fetch: fetchFake as typeof fetch, calls, objects }
}
