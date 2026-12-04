import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import { MAX_CODE_ATTEMPTS, type StoredVerification } from "../domain/verification"
import type { EmailVerificationRepository } from "../repositories/email-verification-repository"

const toStored = (row: {
  user_id: string
  token_hash: string
  code_hash: string
  password_hash: string
  expires_at: Date
  attempts: number
}): StoredVerification => ({
  userId: row.user_id,
  tokenHash: row.token_hash,
  codeHash: row.code_hash,
  passwordHash: row.password_hash,
  expiresAt: row.expires_at,
  attempts: row.attempts,
})

export const createEmailVerificationDatabase = (database: Kysely<Database>): EmailVerificationRepository => ({
  save: async ({ userId, tokenHash, codeHash, passwordHash, expiresAt }) => {
    // One statement: the row is written only while the password it is bound to is still the user's.
    await sql`
      insert into email_verifications (user_id, token_hash, code_hash, password_hash, expires_at)
      select id, ${tokenHash}, ${codeHash}, password_hash, ${expiresAt}::timestamptz
      from users
      where id = ${userId} and password_hash = ${passwordHash}
      on conflict (user_id) do update set
        token_hash = excluded.token_hash,
        code_hash = excluded.code_hash,
        password_hash = excluded.password_hash,
        expires_at = excluded.expires_at,
        attempts = 0`.execute(database)
  },

  replaceCode: async ({ tokenHash, codeHash, expiresAt }) => {
    const result = await sql<{
      user_id: string
      token_hash: string
      code_hash: string
      password_hash: string
      expires_at: Date
      attempts: number
    }>`
      update email_verifications set code_hash = ${codeHash}, expires_at = ${expiresAt}::timestamptz, attempts = 0
      where token_hash = ${tokenHash}
        and password_hash = (select password_hash from users where id = user_id)
      returning *`.execute(database)
    const row = result.rows[0]
    return row === undefined ? undefined : toStored(row)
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

  consumeAndVerify: async ({ tokenHash, codeHash, now }) => {
    // One statement: the delete decides the single winner and the user is marked verified in the same snapshot. The row
    // must hold the compared code and the user's current password, so a resend or re-sign-up in between makes it stale.
    const result = await sql<{ id: string; email: string; password_hash: string }>`
      with consumed as (
        delete from email_verifications
        where token_hash = ${tokenHash} and code_hash = ${codeHash}
          and password_hash = (select password_hash from users where id = user_id)
          and attempts <= ${MAX_CODE_ATTEMPTS} and expires_at > ${now}
        returning user_id
      )
      update users set email_verified_at = ${now}
      where id in (select user_id from consumed)
      returning id, email, password_hash`.execute(database)
    const row = result.rows[0]
    return row === undefined ? undefined : { userId: row.id, email: row.email, passwordHash: row.password_hash }
  },

  delete: async (userId) => {
    await database.deleteFrom("email_verifications").where("user_id", "=", userId).execute()
  },
})
