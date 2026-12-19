import { afterAll, describe, test } from "bun:test"

import { createPasskeyDatabase } from "../../../src/identity/database/passkey-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describePasskeyRepositoryContract } from "./passkey-repository-contract"

describePasskeyRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return { users: repositories.userRepository, passkeys: repositories.passkeyRepository }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely PasskeyRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describePasskeyRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    passkeys: createPasskeyDatabase(database),
  }))
}
