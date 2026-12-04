import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { StoredEmailChange } from "../domain/account"
import { MAX_CODE_ATTEMPTS } from "../domain/verification"
import type { EmailChangeRepository } from "../repositories/email-change-repository"

const toStored = (row: {
  user_id: string
  new_email: string
  code_hash: string
  expires_at: Date
  attempts: number
}): StoredEmailChange => ({
  userId: row.user_id,
  newEmail: row.new_email,
  codeHash: row.code_hash,
  expiresAt: row.expires_at,
  attempts: row.attempts,
})

export const createEmailChangeDatabase = (database: Kysely<Database>): EmailChangeRepository => ({
  save: async ({ userId, newEmail, codeHash, expiresAt }) => {
    await database
      .insertInto("email_changes")
      .values({ user_id: userId, new_email: newEmail, code_hash: codeHash, expires_at: expiresAt })
      .onConflict((conflict) =>
        conflict.column("user_id").doUpdateSet({
          new_email: newEmail,
          code_hash: codeHash,
          expires_at: expiresAt,
          attempts: 0,
        }),
      )
      .execute()
  },

  replaceCode: async ({ userId, codeHash, expiresAt }) => {
    const result = await database
      .updateTable("email_changes")
      .set({ code_hash: codeHash, expires_at: expiresAt, attempts: 0 })
      .where("user_id", "=", userId)
      .executeTakeFirst()
    return result.numUpdatedRows > 0n
  },

  find: async (userId) => {
    const row = await database.selectFrom("email_changes").selectAll().where("user_id", "=", userId).executeTakeFirst()
    return row === undefined ? undefined : toStored(row)
  },

  consumeAttempt: async (userId, now) => {
    // One statement: the cap and expiry checks and the increment cannot be split by a parallel request.
    const reserved = await database
      .updateTable("email_changes")
      .set({ attempts: sql`attempts + 1` })
      .where("user_id", "=", userId)
      .where("attempts", "<", MAX_CODE_ATTEMPTS)
      .where("expires_at", ">", now)
      .returningAll()
      .executeTakeFirst()
    return reserved === undefined ? undefined : toStored(reserved)
  },

  delete: async (userId) => {
    await database.deleteFrom("email_changes").where("user_id", "=", userId).execute()
  },
})
