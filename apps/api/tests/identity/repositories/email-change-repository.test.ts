import { afterAll, describe, test } from "bun:test"

import { createEmailChangeDatabase } from "../../../src/identity/database/email-change-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describeEmailChangeRepositoryContract } from "./email-change-repository-contract"

describeEmailChangeRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return { users: repositories.userRepository, emailChanges: repositories.emailChangeRepository }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely EmailChangeRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeEmailChangeRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    emailChanges: createEmailChangeDatabase(database),
  }))
}
