import { afterAll, describe, test } from "bun:test"

import { createDatabase, createPool } from "../src/database"
import { createKyselyAccountStore } from "../src/kysely-account-store"
import { describeAccountStoreContract } from "./account-store-contract"

// Runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely AccountStore", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeAccountStoreContract("Kysely", () => createKyselyAccountStore(database))
}
