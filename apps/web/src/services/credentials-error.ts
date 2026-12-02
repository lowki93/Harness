// A credentials form that failed local validation, before any request is sent (D32).
export type CredentialsError = "missingInput" | "invalidEmail" | "invalidPassword" | "passwordsDiffer"
