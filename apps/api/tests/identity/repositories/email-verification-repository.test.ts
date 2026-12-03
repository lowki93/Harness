import { afterAll, describe, test } from "bun:test"

import { createEmailVerificationDatabase } from "../../../src/identity/database/email-verification-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describeEmailVerificationRepositoryContract } from "./email-verification-repository-contract"

describeEmailVerificationRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return { users: repositories.userRepository, verifications: repositories.emailVerificationRepository }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely EmailVerificationRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeEmailVerificationRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    verifications: createEmailVerificationDatabase(database),
  }))
}
