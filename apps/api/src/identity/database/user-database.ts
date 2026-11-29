import { randomUUID } from "node:crypto"

import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { UserRepository } from "../repositories/user-repository"

const uniqueViolationCode = "23505"

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === uniqueViolationCode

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
      .select(["id", "email", "password_hash"])
      .where("email", "=", email)
      .executeTakeFirst()
    return row === undefined ? undefined : { id: row.id, email: row.email, passwordHash: row.password_hash }
  },
})
