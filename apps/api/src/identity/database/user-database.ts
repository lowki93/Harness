import { randomUUID } from "node:crypto"

import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { UserProfile, UserWithPasswordHash } from "../domain/user"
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

const usernameConstraint = "users_username_key"

// By constraint name, so a username race is never read as email_taken.
const isUsernameViolation = (error: unknown) =>
  isUniqueViolation(error) && typeof error === "object" && error !== null && "constraint" in error && error.constraint === usernameConstraint

const profileColumns = ["id", "email", "username", "full_name", "avatar_key"] as const

const toProfile = (row: {
  id: string
  email: string
  username: string | null
  full_name: string | null
  avatar_key: string | null
}): UserProfile => ({
  id: row.id,
  email: row.email,
  username: row.username,
  fullName: row.full_name,
  avatarKey: row.avatar_key,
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

  findProfile: async (id) => {
    const row = await database.selectFrom("users").select(profileColumns).where("id", "=", id).executeTakeFirst()
    return row === undefined ? undefined : toProfile(row)
  },

  updateProfile: async ({ id, username, fullName }) => {
    try {
      const row = await database
        .updateTable("users")
        .set({ username, full_name: fullName })
        .where("id", "=", id)
        .returning(profileColumns)
        .executeTakeFirst()
      return row === undefined ? undefined : toProfile(row)
    } catch (error) {
      if (isUsernameViolation(error)) return "username_taken"
      throw error
    }
  },

  setAvatarKey: async ({ id, avatarKey }) => {
    const result = await database.updateTable("users").set({ avatar_key: avatarKey }).where("id", "=", id).executeTakeFirst()
    return result.numUpdatedRows > 0n
  },

  deleteById: async (id) => {
    // One statement; the foreign keys cascade to the sessions and the pending rows.
    const result = await database.deleteFrom("users").where("id", "=", id).executeTakeFirst()
    return result.numDeletedRows > 0n
  },
})
