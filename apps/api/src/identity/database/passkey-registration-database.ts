import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import type { PasskeyRegistrationRepository } from "../repositories/passkey-registration-repository"

export const createPasskeyRegistrationDatabase = (database: Kysely<Database>): PasskeyRegistrationRepository => ({
  save: async ({ userId, challenge, expiresAt }) => {
    await database
      .insertInto("passkey_registrations")
      .values({ user_id: userId, challenge, expires_at: expiresAt })
      .onConflict((conflict) => conflict.column("user_id").doUpdateSet({ challenge, expires_at: expiresAt }))
      .execute()
  },

  consume: async (userId, now) => {
    // One statement: the row goes whether or not it expired, and only one caller can take it.
    const row = await database
      .deleteFrom("passkey_registrations")
      .where("user_id", "=", userId)
      .returning(["challenge", "expires_at"])
      .executeTakeFirst()
    return row !== undefined && row.expires_at > now ? row.challenge : undefined
  },
})
