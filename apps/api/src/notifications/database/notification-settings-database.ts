import type { Kysely } from "kysely"

import type { Database } from "../../shared/database"
import { isNotificationType } from "../domain/notification"
import { NotificationChannels, type OptOut } from "../domain/notification-settings"
import type { NotificationSettingsRepository } from "../repositories/notification-settings-repository"

const toOptOut = ({ type, channel }: { readonly type: string; readonly channel: string }): OptOut => {
  const knownChannel = NotificationChannels.find((candidate) => candidate === channel)
  if (!isNotificationType(type) || knownChannel === undefined) throw new Error(`Unknown opt-out stored: ${type}/${channel}`)
  return { type, channel: knownChannel }
}

export const createNotificationSettingsDatabase = (database: Kysely<Database>): NotificationSettingsRepository => ({
  listOptOuts: async (userId) => {
    const rows = await database
      .selectFrom("notification_opt_outs")
      .select(["type", "channel"])
      .where("user_id", "=", userId)
      .execute()
    return rows.map(toOptOut)
  },

  replaceOptOuts: async (userId, optOuts) => {
    await database.transaction().execute(async (transaction) => {
      await transaction.deleteFrom("notification_opt_outs").where("user_id", "=", userId).execute()
      if (optOuts.length === 0) return
      await transaction
        .insertInto("notification_opt_outs")
        .values(optOuts.map(({ type, channel }) => ({ user_id: userId, type, channel })))
        .execute()
    })
  },
})
