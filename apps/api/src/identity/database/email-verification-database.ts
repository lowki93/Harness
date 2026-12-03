import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { EmailVerificationRepository } from "../repositories/email-verification-repository"

export const createEmailVerificationDatabase = (database: Kysely<Database>): EmailVerificationRepository => ({
  save: async ({ userId, tokenHash, codeHash, expiresAt }) => {
    await database
      .insertInto("email_verifications")
      .values({ user_id: userId, token_hash: tokenHash, code_hash: codeHash, expires_at: expiresAt })
      .onConflict((conflict) =>
        conflict
          .column("user_id")
          .doUpdateSet({ token_hash: tokenHash, code_hash: codeHash, expires_at: expiresAt, attempts: 0 }),
      )
      .execute()
  },

  findByTokenHash: async (tokenHash) => {
    const row = await database
      .selectFrom("email_verifications")
      .selectAll()
      .where("token_hash", "=", tokenHash)
      .executeTakeFirst()
    return row === undefined
      ? undefined
      : {
          userId: row.user_id,
          tokenHash: row.token_hash,
          codeHash: row.code_hash,
          expiresAt: row.expires_at,
          attempts: row.attempts,
        }
  },

  recordFailedAttempt: async (userId) => {
    await database
      .updateTable("email_verifications")
      .set({ attempts: sql`attempts + 1` })
      .where("user_id", "=", userId)
      .execute()
  },

  delete: async (userId) => {
    await database.deleteFrom("email_verifications").where("user_id", "=", userId).execute()
  },
})
