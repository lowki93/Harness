import { z } from "@hono/zod-openapi"

const environment = z.string().default("development").parse(process.env["NODE_ENV"])

let serviceRevision = "dev"

// Called once at startup with the revision parsed by the config; the log module reads no env for it.
export const configureLog = (options: { readonly serviceRevision: string }) => {
  serviceRevision = options.serviceRevision
}

// Spread last so a caller field can never overwrite a required key.
const base = (message: string) => ({
  message,
  service_name: "harness-api",
  service_revision: serviceRevision,
  environment,
})

export const logError = (message: string, error: unknown) => {
  console.error(
    JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      ...base(message),
    }),
  )
}

// Callers pass identifiers only: never an email, password or token.
export const logInfo = (message: string, fields: Readonly<Record<string, string>> = {}) => {
  console.log(JSON.stringify({ ...fields, ...base(message) }))
}
