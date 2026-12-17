import { afterAll, describe, test } from "bun:test"

import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createStravaConnectionDatabase } from "../../../src/strava/database/strava-connection-database"
import { createInMemoryRepositories } from "../../identity/fakes/in-memory-repositories"
import { describeStravaConnectionRepositoryContract } from "./strava-connection-repository-contract"

describeStravaConnectionRepositoryContract("in-memory", createInMemoryRepositories)

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely StravaConnectionRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeStravaConnectionRepositoryContract("Kysely", () => ({
    userRepository: createUserDatabase(database),
    stravaConnectionRepository: createStravaConnectionDatabase(database),
  }))
}
