import { logInfo } from "./log"
import type { Mailer } from "./mailer"

// Dev-only exception to "no code in logs" (D13): the variables, code included, are logged so a developer can read them; never the recipient.
export const createConsoleMailer = (): Mailer => ({
  send: async (message) => {
    logInfo("mail_logged", { ...message.variables, template: message.template })
    return { ok: true }
  },
})
