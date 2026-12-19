import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { StoredPasskey } from "../domain/passkey"
import type { PasskeyRepository } from "../repositories/passkey-repository"

const uniqueViolationCode = "23505"

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === uniqueViolationCode

const toStored = (row: {
  id: string
  user_id: string
  credential_id: string
  public_key: string
  counter: string
  transports: string[]
  name: string
  created_at: Date
  last_used_at: Date | null
}): StoredPasskey => ({
  id: row.id,
  userId: row.user_id,
  credentialId: row.credential_id,
  publicKey: row.public_key,
  counter: Number(row.counter),
  transports: row.transports,
  name: row.name,
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
})

export const createPasskeyDatabase = (database: Kysely<Database>): PasskeyRepository => ({
  listByUserId: async (userId) => {
    const rows = await database
      .selectFrom("user_passkeys")
      .selectAll()
      .where("user_id", "=", userId)
      .orderBy("created_at")
      .orderBy("id")
      .execute()
    return rows.map(toStored)
  },

  create: async ({ userId, credentialId, publicKey, counter, transports, name, now }) => {
    try {
      const row = await database
        .insertInto("user_passkeys")
        .values({
          user_id: userId,
          credential_id: credentialId,
          public_key: publicKey,
          counter,
          transports: [...transports],
          name,
          created_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow()
      return toStored(row)
    } catch (error) {
      if (isUniqueViolation(error)) return "credential_taken"
      throw error
    }
  },

  recordUse: async ({ passkeyId, counter, now }) => {
    await database.updateTable("user_passkeys").set({ counter, last_used_at: now }).where("id", "=", passkeyId).execute()
  },

  deleteForUser: async (userId, passkeyId) => {
    const row = await database
      .deleteFrom("user_passkeys")
      .where("id", "=", passkeyId)
      .where("user_id", "=", userId)
      .returningAll()
      .executeTakeFirst()
    return row === undefined ? undefined : toStored(row)
  },
})
