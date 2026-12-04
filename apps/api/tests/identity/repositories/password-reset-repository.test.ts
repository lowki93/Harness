import { afterAll, describe, test } from "bun:test"

import { createEmailChangeDatabase } from "../../../src/identity/database/email-change-database"
import { createEmailVerificationDatabase } from "../../../src/identity/database/email-verification-database"
import { createPasswordResetDatabase } from "../../../src/identity/database/password-reset-database"
import { createSessionDatabase } from "../../../src/identity/database/session-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describePasswordResetRepositoryContract } from "./password-reset-repository-contract"

describePasswordResetRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return {
    users: repositories.userRepository,
    sessions: repositories.sessionRepository,
    verifications: repositories.emailVerificationRepository,
    emailChanges: repositories.emailChangeRepository,
    resets: repositories.passwordResetRepository,
  }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely PasswordResetRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describePasswordResetRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    sessions: createSessionDatabase(database),
    verifications: createEmailVerificationDatabase(database),
    emailChanges: createEmailChangeDatabase(database),
    resets: createPasswordResetDatabase(database),
  }))
}
