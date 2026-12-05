import { randomUUID } from "node:crypto"

import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { UserWithPasswordHash } from "../domain/user"
import type { UserRepository } from "../repositories/user-repository"

const uniqueViolationCode = "23505"

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === uniqueViolationCode

const toUser = (row: {
  id: string
  email: string
  password_hash: string
  email_verified_at: Date | null
}): UserWithPasswordHash => ({
  id: row.id,
  email: row.email,
  passwordHash: row.password_hash,
  verified: row.email_verified_at !== null,
})

export const createUserDatabase = (database: Kysely<Database>): UserRepository => ({
  create: async ({ email, passwordHash, now }) => {
    const id = randomUUID()
    try {
      await database
        .insertInto("users")
        .values({ id, email, password_hash: passwordHash, created_at: now })
        .execute()
    } catch (error) {
      if (isUniqueViolation(error)) return "email_taken"
      throw error
    }
    return { id, email }
  },

  findByEmail: async (email) => {
    const row = await database
      .selectFrom("users")
      .select(["id", "email", "password_hash", "email_verified_at"])
      .where("email", "=", email)
      .executeTakeFirst()
    return row === undefined ? undefined : toUser(row)
  },

  findById: async (id) => {
    const row = await database
      .selectFrom("users")
      .select(["id", "email", "password_hash", "email_verified_at"])
      .where("id", "=", id)
      .executeTakeFirst()
    return row === undefined ? undefined : toUser(row)
  },

  replaceUnverifiedPassword: async ({ id, passwordHash }) => {
    const result = await database
      .updateTable("users")
      .set({ password_hash: passwordHash })
      .where("id", "=", id)
      .where("email_verified_at", "is", null)
      .executeTakeFirst()
    return result.numUpdatedRows > 0n
  },

  updatePassword: async ({ id, currentHash, newHash }) => {
    const result = await database
      .updateTable("users")
      .set({ password_hash: newHash })
      .where("id", "=", id)
      .where("password_hash", "=", currentHash)
      .executeTakeFirst()
    return result.numUpdatedRows > 0n
  },

  updateEmail: async ({ id, email }) => {
    try {
      await database.updateTable("users").set({ email }).where("id", "=", id).execute()
    } catch (error) {
      if (isUniqueViolation(error)) return "email_taken"
      throw error
    }
    return { id, email }
  },

  deleteUnverifiedByEmail: async (email) => {
    // One statement; the foreign keys cascade to the sessions and the pending rows.
    await database.deleteFrom("users").where("email", "=", email).where("email_verified_at", "is", null).execute()
  },

  deleteById: async (id) => {
    // One statement; the foreign keys cascade to the sessions and the pending rows.
    const result = await database.deleteFrom("users").where("id", "=", id).executeTakeFirst()
    return result.numDeletedRows > 0n
  },
})
