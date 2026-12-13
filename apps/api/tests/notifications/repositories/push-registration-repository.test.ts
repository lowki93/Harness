import { afterAll, describe, test } from "bun:test"

import { createPasswordResetDatabase } from "../../../src/identity/database/password-reset-database"
import { createSessionDatabase } from "../../../src/identity/database/session-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createPushRegistrationDatabase } from "../../../src/notifications/database/push-registration-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { describePushRegistrationRepositoryContract } from "./push-registration-repository-contract"

describePushRegistrationRepositoryContract("in-memory", createInMemoryRepositories)

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely PushRegistrationRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describePushRegistrationRepositoryContract("Kysely", () => ({
    userRepository: createUserDatabase(database),
    sessionRepository: createSessionDatabase(database),
    passwordResetRepository: createPasswordResetDatabase(database),
    pushRegistrationRepository: createPushRegistrationDatabase(database),
  }))
}
