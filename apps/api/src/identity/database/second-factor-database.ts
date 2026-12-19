import { sql, type Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { StoredSecondFactorStep } from "../domain/second-factor"
import { MAX_CODE_ATTEMPTS } from "../domain/verification"
import type { SecondFactorRepository } from "../repositories/second-factor-repository"

interface StepRow {
  user_id: string
  token_hash: string
  password_hash: string
  challenge: string | null
  code_hash: string | null
  handoff_code_hash: string | null
  expires_at: Date
  attempts: number
}

const toStored = (row: StepRow): StoredSecondFactorStep => ({
  userId: row.user_id,
  tokenHash: row.token_hash,
  passwordHash: row.password_hash,
  challenge: row.challenge,
  codeHash: row.code_hash,
  handoffCodeHash: row.handoff_code_hash,
  expiresAt: row.expires_at,
  attempts: row.attempts,
})

// A step is live while it has not expired and is still bound to the User's current password (D27).
const live = (tokenHash: string, now: Date) => sql`
  token_hash = ${tokenHash} and expires_at > ${now}
  and password_hash = (select password_hash from users where id = user_id)`

export const createSecondFactorDatabase = (database: Kysely<Database>): SecondFactorRepository => {
  const updateLive = async (tokenHash: string, now: Date, set: ReturnType<typeof sql>) => {
    const result = await sql<StepRow>`
      update second_factor_steps set ${set}
      where ${live(tokenHash, now)}
      returning *`.execute(database)
    const row = result.rows[0]
    return row === undefined ? undefined : toStored(row)
  }

  return {
    save: async ({ userId, tokenHash, passwordHash, expiresAt }) => {
      // One statement: the row is written only while the password it is bound to is still the User's.
      const result = await sql`
        insert into second_factor_steps (user_id, token_hash, password_hash, expires_at)
        select id, ${tokenHash}, password_hash, ${expiresAt}::timestamptz
        from users
        where id = ${userId} and password_hash = ${passwordHash}
        on conflict (user_id) do update set
          token_hash = excluded.token_hash,
          password_hash = excluded.password_hash,
          expires_at = excluded.expires_at,
          challenge = null,
          code_hash = null,
          handoff_code_hash = null,
          attempts = 0
        returning user_id`.execute(database)
      return result.rows.length > 0
    },

    findLive: async (tokenHash, now) => {
      const result = await sql<StepRow>`select * from second_factor_steps where ${live(tokenHash, now)}`.execute(database)
      const row = result.rows[0]
      return row === undefined ? undefined : toStored(row)
    },

    setChallenge: ({ tokenHash, challenge, now }) => updateLive(tokenHash, now, sql`challenge = ${challenge}`),

    takeChallenge: async (tokenHash, now) => {
      // One statement: the old challenge is read and cleared together, so only one caller holds it.
      const result = await sql<StepRow>`
        with taken as (
          select user_id, challenge from second_factor_steps
          where ${live(tokenHash, now)}
          for update
        )
        update second_factor_steps as step set challenge = null
        from taken
        where step.user_id = taken.user_id
        returning step.user_id, step.token_hash, step.password_hash, taken.challenge,
          step.code_hash, step.handoff_code_hash, step.expires_at, step.attempts`.execute(database)
      const row = result.rows[0]
      return row === undefined ? undefined : toStored(row)
    },

    setCode: ({ tokenHash, codeHash, now }) => updateLive(tokenHash, now, sql`code_hash = ${codeHash}, attempts = 0`),

    consumeAttempt: async (tokenHash, now) => {
      // One statement: the cap, the liveness check and the increment cannot be split by a parallel request.
      const result = await sql<StepRow>`
        update second_factor_steps set attempts = attempts + 1
        where ${live(tokenHash, now)} and attempts < ${MAX_CODE_ATTEMPTS}
        returning *`.execute(database)
      const row = result.rows[0]
      return row === undefined ? undefined : toStored(row)
    },

    setHandoffCode: async ({ tokenHash, handoffCodeHash, now }) =>
      (await updateLive(tokenHash, now, sql`handoff_code_hash = ${handoffCodeHash}`)) !== undefined,

    consume: async ({ tokenHash, now, codeHash, handoffCodeHash }) => {
      // One statement: the delete decides the single winner.
      const result = await sql<{ user_id: string; password_hash: string }>`
        delete from second_factor_steps
        where ${live(tokenHash, now)}
          and (${codeHash ?? null}::text is null or code_hash = ${codeHash ?? null})
          and (${handoffCodeHash ?? null}::text is null or handoff_code_hash = ${handoffCodeHash ?? null})
        returning user_id, password_hash`.execute(database)
      const row = result.rows[0]
      return row === undefined ? undefined : { userId: row.user_id, passwordHash: row.password_hash }
    },

    delete: async (userId) => {
      await database.deleteFrom("second_factor_steps").where("user_id", "=", userId).execute()
    },
  }
}
