import { afterAll, describe, test } from "bun:test"

import { createPasskeyRegistrationDatabase } from "../../../src/identity/database/passkey-registration-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describePasskeyRegistrationRepositoryContract } from "./passkey-registration-repository-contract"

describePasskeyRegistrationRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return { users: repositories.userRepository, registrations: repositories.passkeyRegistrationRepository }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely PasskeyRegistrationRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describePasskeyRegistrationRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    registrations: createPasskeyRegistrationDatabase(database),
  }))
}
