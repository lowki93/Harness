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

  markVerified: async ({ id, now }) => {
    await database.updateTable("users").set({ email_verified_at: now }).where("id", "=", id).execute()
  },
})
