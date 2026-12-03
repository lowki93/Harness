import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import { MAX_CODE_ATTEMPTS, type StoredVerification } from "../domain/verification"
import type { EmailVerificationRepository } from "../repositories/email-verification-repository"

const toStored = (row: {
  user_id: string
  token_hash: string
  code_hash: string
  expires_at: Date
  attempts: number
}): StoredVerification => ({
  userId: row.user_id,
  tokenHash: row.token_hash,
  codeHash: row.code_hash,
  expiresAt: row.expires_at,
  attempts: row.attempts,
})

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
    return row === undefined ? undefined : toStored(row)
  },

  consumeAttempt: async (tokenHash, now) => {
    // One statement: the cap and expiry checks and the increment cannot be split by a parallel request.
    const reserved = await database
      .updateTable("email_verifications")
      .set({ attempts: sql`attempts + 1` })
      .where("token_hash", "=", tokenHash)
      .where("attempts", "<", MAX_CODE_ATTEMPTS)
      .where("expires_at", ">", now)
      .returningAll()
      .executeTakeFirst()
    if (reserved !== undefined) return { status: "reserved", verification: toStored(reserved) }
    const existing = await database
      .selectFrom("email_verifications")
      .select("user_id")
      .where("token_hash", "=", tokenHash)
      .executeTakeFirst()
    return existing === undefined ? { status: "unknown" } : { status: "unusable", userId: existing.user_id }
  },

  consumeAndVerify: async ({ tokenHash, now }) => {
    // One statement: the delete decides the single winner and the user is marked verified in the same snapshot.
    const result = await sql<{ id: string; email: string }>`
      with consumed as (
        delete from email_verifications
        where token_hash = ${tokenHash} and attempts <= ${MAX_CODE_ATTEMPTS} and expires_at > ${now}
        returning user_id
      )
      update users set email_verified_at = ${now}
      where id in (select user_id from consumed)
      returning id, email`.execute(database)
    const row = result.rows[0]
    return row === undefined ? undefined : { userId: row.id, email: row.email }
  },

  delete: async (userId) => {
    await database.deleteFrom("email_verifications").where("user_id", "=", userId).execute()
  },
})
