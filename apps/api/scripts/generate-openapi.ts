import { createApp, openApiInfo } from "../src/app"

// The contract does not depend on the database or the repositories: stubs keep generate free of DATABASE_URL.
const unused = () => {
  throw new Error("generate-openapi never calls a repository")
}
const app = createApp({
  checkDatabase: async () => {},
  userRepository: {
    create: unused,
    findByEmail: unused,
    findById: unused,
    replaceUnverifiedPassword: unused,
    updatePassword: unused,
    updateEmail: unused,
    deleteUnverifiedByEmail: unused,
    findProfile: unused,
    updateProfile: unused,
    setAvatarKey: unused,
    deleteById: unused,
  },
  sessionRepository: { create: unused, findByTokenHash: unused, touch: unused, listActive: unused, delete: unused, deleteForUser: unused, deleteOthers: unused },
  emailVerificationRepository: { save: unused, replaceCode: unused, findByTokenHash: unused, consumeAttempt: unused, consumeAndVerify: unused, delete: unused },
  emailChangeRepository: { save: unused, replaceCode: unused, find: unused, consumeAttempt: unused, delete: unused },
  passwordResetRepository: { save: unused, consumeAttempt: unused, consume: unused },
  passkeyRepository: { listByUserId: unused, create: unused, recordUse: unused, deleteForUser: unused },
  passkeyRegistrationRepository: { save: unused, consume: unused },
  secondFactorRepository: { save: unused, findLive: unused, setChallenge: unused, takeChallenge: unused, setCode: unused, consumeAttempt: unused, setHandoffCode: unused, consume: unused, delete: unused },
  notificationRepository: { create: unused, listNewest: unused, countUnread: unused, markAllRead: unused },
  notificationSettingsRepository: { listOptOuts: unused, replaceOptOuts: unused },
  pushRegistrationRepository: { upsert: unused, remove: unused, removeByToken: unused, listOthers: unused },
  stravaConnectionRepository: { upsert: unused, replaceTokens: unused, findByUserId: unused, deleteByUserId: unused, deleteByRefreshToken: unused },
  mailer: { send: unused },
  now: () => new Date(),
  appBaseUrl: "http://localhost:5173",
  cookieSecure: true,
  clientAddress: () => "unused",
})
const document = app.getOpenAPI31Document(openApiInfo)
const target = new URL("../../../packages/contract/openapi.json", import.meta.url)

await Bun.write(target, `${JSON.stringify(document, null, 2)}\n`)
