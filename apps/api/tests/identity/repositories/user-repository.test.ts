import { afterAll, describe, test } from "bun:test"

import { createEmailVerificationDatabase } from "../../../src/identity/database/email-verification-database"
import { createEmailChangeDatabase } from "../../../src/identity/database/email-change-database"
import { createPasswordResetDatabase } from "../../../src/identity/database/password-reset-database"
import { createSessionDatabase } from "../../../src/identity/database/session-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describeUserRepositoryContract } from "./user-repository-contract"

describeUserRepositoryContract("in-memory", () => {
  const repositories = createInMemoryRepositories()
  return {
    users: repositories.userRepository,
    verifications: repositories.emailVerificationRepository,
    sessions: repositories.sessionRepository,
    emailChanges: repositories.emailChangeRepository,
    passwordResets: repositories.passwordResetRepository,
  }
})

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely UserRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeUserRepositoryContract("Kysely", () => ({
    users: createUserDatabase(database),
    verifications: createEmailVerificationDatabase(database),
    sessions: createSessionDatabase(database),
    emailChanges: createEmailChangeDatabase(database),
    passwordResets: createPasswordResetDatabase(database),
  }))
}
