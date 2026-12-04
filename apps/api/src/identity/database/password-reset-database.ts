import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { StoredPasswordReset } from "../domain/password-reset"
import { MAX_CODE_ATTEMPTS } from "../domain/verification"
import type { PasswordResetRepository } from "../repositories/password-reset-repository"

const toStored = (row: {
  user_id: string
  token_hash: string
  code_hash: string
  expires_at: Date
  attempts: number
}): StoredPasswordReset => ({
  userId: row.user_id,
  tokenHash: row.token_hash,
  codeHash: row.code_hash,
  expiresAt: row.expires_at,
  attempts: row.attempts,
})

export const createPasswordResetDatabase = (database: Kysely<Database>): PasswordResetRepository => ({
  save: async ({ userId, tokenHash, codeHash, expiresAt }) => {
    await database
      .insertInto("password_resets")
      .values({ user_id: userId, token_hash: tokenHash, code_hash: codeHash, expires_at: expiresAt })
      .onConflict((conflict) =>
        conflict.column("user_id").doUpdateSet({
          token_hash: tokenHash,
          code_hash: codeHash,
          expires_at: expiresAt,
          attempts: 0,
        }),
      )
      .execute()
  },

  consumeAttempt: async (tokenHash, now) => {
    // One statement: the cap and expiry checks and the increment cannot be split by a parallel request.
    const reserved = await database
      .updateTable("password_resets")
      .set({ attempts: sql`attempts + 1` })
      .where("token_hash", "=", tokenHash)
      .where("attempts", "<", MAX_CODE_ATTEMPTS)
      .where("expires_at", ">", now)
      .returningAll()
      .executeTakeFirst()
    if (reserved !== undefined) return { status: "reserved", reset: toStored(reserved) }
    const existing = await database
      .selectFrom("password_resets")
      .select("user_id")
      .where("token_hash", "=", tokenHash)
      .executeTakeFirst()
    return existing === undefined ? { status: "unknown" } : { status: "unusable", userId: existing.user_id }
  },

  consume: ({ tokenHash, codeHash, newPasswordHash, now }) =>
    database.transaction().execute(async (transaction) => {
      // The delete decides the single winner: the row must hold the compared code and still be usable.
      const consumed = await transaction
        .deleteFrom("password_resets")
        .where("token_hash", "=", tokenHash)
        .where("code_hash", "=", codeHash)
        .where("attempts", "<=", MAX_CODE_ATTEMPTS)
        .where("expires_at", ">", now)
        .returning("user_id")
        .executeTakeFirst()
      if (consumed === undefined) return undefined
      const user = await transaction
        .updateTable("users")
        .set({ password_hash: newPasswordHash, email_verified_at: sql`coalesce(email_verified_at, ${now})` })
        .where("id", "=", consumed.user_id)
        .returning(["id", "email"])
        .executeTakeFirst()
      if (user === undefined) return undefined
      await transaction.deleteFrom("email_verifications").where("user_id", "=", user.id).execute()
      await transaction.deleteFrom("email_changes").where("user_id", "=", user.id).execute()
      await transaction.deleteFrom("user_sessions").where("user_id", "=", user.id).execute()
      return { userId: user.id, email: user.email }
    }),
})
