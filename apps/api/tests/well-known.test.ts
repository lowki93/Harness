import { describe, expect, test } from "bun:test"

import { createApp } from "../src/app"
import { createInMemoryRepositories } from "./identity/fakes/in-memory-repositories"
import { createRecordingMailer } from "./shared/fakes/recording-mailer"

const app = createApp({
  checkDatabase: async () => {},
  ...createInMemoryRepositories(),
  mailer: createRecordingMailer().mailer,
  now: () => new Date("2026-01-01T00:00:00Z"),
  appBaseUrl: "https://harness.example.com",
  cookieSecure: true,
  clientAddress: () => "unknown",
  docsAccess: { mode: "open" },
})

describe("GET /.well-known/apple-app-site-association", () => {
  test("lists the iOS app for the code links as application/json", async () => {
    const response = await app.request("/.well-known/apple-app-site-association")

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("application/json")
    expect(await response.json()).toEqual({
      applinks: {
        details: [{ appIDs: ["6ER5525RHJ.com.harness.app"], components: [{ "/": "/code-link/*" }] }],
      },
    })
  })
})

describe("GET /.well-known/assetlinks.json", () => {
  test("lists the Android package with a marked placeholder fingerprint as application/json", async () => {
    const response = await app.request("/.well-known/assetlinks.json")

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("application/json")
    const body = (await response.json()) as { relation: string[]; target: { package_name: string; sha256_cert_fingerprints: string[] } }[]
    expect(body).toHaveLength(1)
    expect(body[0]?.relation).toEqual(["delegate_permission/common.handle_all_urls"])
    expect(body[0]?.target.package_name).toBe("com.harness.app")
    expect(body[0]?.target.sha256_cert_fingerprints).toEqual(["TODO:REPLACE_WITH_RELEASE_SHA256_CERT_FINGERPRINT"])
  })
})

describe("OpenAPI document", () => {
  test("does not list the association files", async () => {
    const document = (await (await app.request("/openapi.json")).json()) as { paths: Record<string, unknown> }

    expect(Object.keys(document.paths).filter((path) => path.startsWith("/.well-known"))).toEqual([])
  })
})
