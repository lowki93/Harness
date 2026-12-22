import { describe, expect, spyOn, test } from "bun:test"

import { z } from "@hono/zod-openapi"

import { createApp, type DocsAccess } from "../src/app"
import { HealthDegradedResponse, HealthResponse } from "../src/health"
import { createInMemoryRepositories } from "./identity/fakes/in-memory-repositories"
import { createRecordingMailer } from "./shared/fakes/recording-mailer"
import { signUpVerified } from "./identity/services/support"

const buildApp = (checkDatabase: () => Promise<void>, docsAccess: DocsAccess = { mode: "open" }) =>
  createApp({
    checkDatabase,
    ...createInMemoryRepositories(),
    mailer: createRecordingMailer().mailer,
    now: () => new Date("2026-01-01T00:00:00Z"),
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    docsAccess,
  })

const healthyApp = () => buildApp(async () => {})

describe("GET /health", () => {
  test("returns 200 ok when the database check resolves", async () => {
    const response = await healthyApp().request("/health")

    expect(response.status).toBe(200)
    const body = HealthResponse.parse(await response.json())
    expect(body).toEqual({ status: "ok", database: "ok" })
  })

  test("returns 503 degraded without error detail when the database check rejects", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => {})
    const app = buildApp(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:5432 secret-host")
    })

    const response = await app.request("/health")

    expect(response.status).toBe(503)
    const text = await response.text()
    expect(HealthDegradedResponse.parse(JSON.parse(text))).toEqual({
      status: "degraded",
      database: "unreachable",
    })
    expect(text).not.toContain("ECONNREFUSED")
    expect(logged).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(logged.mock.calls[0])).toContain("ECONNREFUSED")
    logged.mockRestore()
  })
})

const OpenApiDocument = z.object({ paths: z.record(z.string(), z.unknown()) })

describe("GET /docs", () => {
  test("serves Swagger UI HTML pointing at the served document", async () => {
    const response = await healthyApp().request("/docs")

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/html")
    expect(await response.text()).toContain("/openapi.json")
  })
})

describe("GET /openapi.json", () => {
  test("serves an OpenAPI document listing /health", async () => {
    const response = await healthyApp().request("/openapi.json")

    expect(response.status).toBe(200)
    const document = OpenApiDocument.parse(await response.json())
    expect(Object.keys(document.paths)).toContain("/health")
  })

  test("lists the auth routes and their security schemes", async () => {
    const response = await healthyApp().request("/openapi.json")

    const document = z
      .object({
        paths: z.record(z.string(), z.unknown()),
        components: z.object({ securitySchemes: z.record(z.string(), z.unknown()) }),
      })
      .parse(await response.json())
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        "/v1/auth/sign-up",
        "/v1/auth/log-in",
        "/v1/auth/verify",
        "/v1/auth/verification/resend",
        "/v1/auth/log-out",
        "/v1/users/me",
        "/v1/users/me/profile",
      ]),
    )
    expect(Object.keys(document.components.securitySchemes)).toEqual(["bearerAuth", "cookieAuth"])
  })

  const TaggedDocument = z.object({
    tags: z.array(z.object({ name: z.string(), description: z.string() })),
    paths: z.record(z.string(), z.record(z.string(), z.object({ tags: z.array(z.string()).optional() }))),
  })

  test("documents the profile and notifications events on the event stream response", async () => {
    const response = await healthyApp().request("/openapi.json")

    const eventsPath = z.object({
      get: z.object({
        responses: z.object({
          "200": z.object({
            description: z.string(),
            content: z.object({
              "text/event-stream": z.object({ schema: z.object({ oneOf: z.array(z.object({ $ref: z.string() })) }) }),
            }),
          }),
        }),
      }),
    })
    const document = z
      .object({
        paths: z.object({ "/v1/events": eventsPath }),
        components: z.object({ schemas: z.record(z.string(), z.unknown()) }),
      })
      .parse(await response.json())
    const ok = document.paths["/v1/events"].get.responses["200"]
    expect(ok.content["text/event-stream"].schema.oneOf.map((entry) => entry.$ref)).toEqual([
      "#/components/schemas/ProfileEvent",
      "#/components/schemas/NotificationsEvent",
    ])
    expect(ok.description).toContain("`profile` then `notifications`")
    expect(Object.keys(document.components.schemas)).toContain("NotificationsEvent")
  })

  test("declares the Health, Auth, Account, Sessions, Passkeys, Events, Notifications and Strava tags in order, each described", async () => {
    const response = await healthyApp().request("/openapi.json")

    const document = TaggedDocument.parse(await response.json())
    expect(document.tags.map((tag) => tag.name)).toEqual([
      "Health",
      "Auth",
      "Account",
      "Sessions",
      "Passkeys",
      "Events",
      "Notifications",
      "Strava",
    ])
    for (const tag of document.tags) expect(tag.description.length).toBeGreaterThan(0)
  })

  test("gives every operation exactly one tag matching its path", async () => {
    const response = await healthyApp().request("/openapi.json")

    const document = TaggedDocument.parse(await response.json())
    // One tag per top-level resource, with no default: a new resource fails here until it gets its own entry.
    const tagByResource = new Map([
      ["auth", "Auth"],
      ["users", "Account"],
      ["sessions", "Sessions"],
      ["passkeys", "Passkeys"],
      ["events", "Events"],
      ["notifications", "Notifications"],
      ["strava", "Strava"],
    ])
    const tagFor = (path: string) => {
      if (path === "/health") return "Health"
      const [, version, resource = ""] = path.split("/")
      return version === "v1" ? tagByResource.get(resource) : undefined
    }
    const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
      Object.values(methods).map((operation) => ({ path, tags: operation.tags })),
    )
    expect(operations).toHaveLength(42)
    for (const { path, tags } of operations) expect<unknown>({ path, tags }).toEqual({ path, tags: [tagFor(path)] })
    // /v1/events is mounted exactly behind requireSession, and under /v1/users only /me exists.
    for (const path of Object.keys(document.paths)) {
      const allowed = !path.startsWith("/v1/events/") && !/^\/v1\/users(?!\/me(\/|$))/.test(path)
      expect({ path, allowed }).toEqual({ path, allowed: true })
    }
  })

  test("keeps /v1/users/me to the attributes of the User", async () => {
    const response = await healthyApp().request("/openapi.json")

    const document = TaggedDocument.parse(await response.json())
    const userOperations = Object.entries(document.paths)
      .filter(([path]) => path === "/v1/users/me" || path.startsWith("/v1/users/me/"))
      .flatMap(([path, methods]) => Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`))
    expect(userOperations.sort()).toEqual(
      [
        "GET /v1/users/me",
        "PUT /v1/users/me/profile",
        "POST /v1/users/me/avatar/upload",
        "PUT /v1/users/me/avatar",
        "DELETE /v1/users/me/avatar",
        "POST /v1/users/me/email",
        "POST /v1/users/me/email/verify",
        "POST /v1/users/me/email/resend",
        "POST /v1/users/me/password",
        "POST /v1/users/me/delete",
      ].sort(),
    )
  })
})

describe("moved routes", () => {
  const movedPaths: ReadonlyArray<readonly [string, string]> = [
    ["GET", "/v1/users/me/sessions"],
    ["POST", "/v1/users/me/sessions/00000000-0000-4000-8000-000000000000/log-out"],
    ["POST", "/v1/users/me/sessions/log-out-others"],
    ["GET", "/v1/users/me/passkeys"],
    ["POST", "/v1/users/me/passkeys/registration-options"],
    ["POST", "/v1/users/me/passkeys"],
    ["DELETE", "/v1/users/me/passkeys/00000000-0000-4000-8000-000000000000"],
    ["GET", "/v1/users/me/notifications"],
    ["POST", "/v1/users/me/notifications/read"],
    ["GET", "/v1/users/me/notification-settings"],
    ["PUT", "/v1/users/me/notification-settings"],
    ["PUT", "/v1/users/me/push-registration"],
    ["DELETE", "/v1/users/me/push-registration"],
    ["GET", "/v1/users/me/events"],
  ]

  test.each(movedPaths)("%s %s answers 404 with a valid session", async (method, path) => {
    const recording = createRecordingMailer()
    const app = createApp({
      checkDatabase: async () => {},
      ...createInMemoryRepositories(),
      mailer: recording.mailer,
      now: () => new Date("2026-01-01T00:00:00Z"),
      appBaseUrl: "https://harness.example.com",
      cookieSecure: true,
      clientAddress: () => "unknown",
    })
    const { token } = await signUpVerified(app, recording)

    const response = await app.request(path, { method, headers: { authorization: `Bearer ${token}` } })

    expect(response.status).toBe(404)
  })

  test.each(movedPaths)("%s %s answers 401 without a session", async (method, path) => {
    const response = await healthyApp().request(path, { method })

    expect(response.status).toBe(401)
  })

  test.each(["/v1/sessions", "/v1/passkeys", "/v1/notifications", "/v1/events"])(
    "%s answers 401 without a session",
    async (path) => {
      const response = await healthyApp().request(path)

      expect(response.status).toBe(401)
    },
  )
})

describe("API docs access", () => {
  const password = "a-long-docs-password"
  const guardedApp = () => buildApp(async () => {}, { mode: "password", password })
  const basic = (user: string, secret: string) => ({ Authorization: `Basic ${btoa(`${user}:${secret}`)}` })

  test.each(["/docs", "/openapi.json"])("%s asks for credentials when guarded", async (path) => {
    const response = await guardedApp().request(path)

    expect(response.status).toBe(401)
    expect(response.headers.get("www-authenticate")).toContain("Basic")
  })

  test.each(["/docs", "/openapi.json"])("%s refuses a wrong password", async (path) => {
    const response = await guardedApp().request(path, { headers: basic("harness", "wrong-password-value") })

    expect(response.status).toBe(401)
  })

  test.each(["/docs", "/openapi.json"])("%s serves with the harness user and the password", async (path) => {
    const response = await guardedApp().request(path, { headers: basic("harness", password) })

    expect(response.status).toBe(200)
  })

  test("the password does not guard the API routes", async () => {
    const response = await guardedApp().request("/health")

    expect(response.status).toBe(200)
  })

  test.each(["/docs", "/openapi.json"])("%s is not served when the docs are off", async (path) => {
    const response = await buildApp(async () => {}, { mode: "off" }).request(path)

    expect(response.status).toBe(404)
  })
})
