import { afterAll, describe, test } from "bun:test"

import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createNotificationDatabase } from "../../../src/notifications/database/notification-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { describeNotificationRepositoryContract } from "./notification-repository-contract"

describeNotificationRepositoryContract("in-memory", createInMemoryRepositories)

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely NotificationRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeNotificationRepositoryContract("Kysely", () => ({
    userRepository: createUserDatabase(database),
    notificationRepository: createNotificationDatabase(database),
  }))
}
