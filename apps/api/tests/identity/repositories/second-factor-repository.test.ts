import { afterAll, describe, test } from "bun:test"

import { createSecondFactorDatabase } from "../../../src/identity/database/second-factor-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describeSecondFactorRepositoryContract } from "./second-factor-repository-contract"

describeSecondFactorRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return { users: repositories.userRepository, steps: repositories.secondFactorRepository }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely SecondFactorRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeSecondFactorRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    steps: createSecondFactorDatabase(database),
  }))
}
