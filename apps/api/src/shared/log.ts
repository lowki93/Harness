let serviceRevision = "dev"
let environment = "development"

// Called once when the runtime is built (per isolate on the Worker) with values parsed by the config; the log module reads no env.
export const configureLog = (options: { readonly serviceRevision: string; readonly environment: string }) => {
  serviceRevision = options.serviceRevision
  environment = options.environment
}

// Spread last so a caller field can never overwrite a required key.
const base = (message: string) => ({
  message,
  service_name: "harness-api",
  service_revision: serviceRevision,
  environment,
})

// Callers pass identifiers only; the error text itself is logged, so never pass a raw error that may carry user data.
export const logError = (
  message: string,
  error: unknown,
  fields: Readonly<Record<string, string>> = {},
) => {
  console.error(
    JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      ...fields,
      ...base(message),
    }),
  )
}

// Callers pass identifiers only: never an email, password or token (the dev-only console mailer is the one exception).
export const logInfo = (message: string, fields: Readonly<Record<string, string>> = {}) => {
  console.log(JSON.stringify({ ...fields, ...base(message) }))
}
