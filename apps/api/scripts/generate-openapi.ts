import { createApp, openApiInfo } from "../src/app"

// The contract does not depend on the database or the store: stubs keep generate free of DATABASE_URL.
const unused = () => {
  throw new Error("generate-openapi never calls the account store")
}
const app = createApp({
  checkDatabase: async () => {},
  accountStore: {
    createAccount: unused,
    findAccountByEmail: unused,
    createSession: unused,
    findSessionByTokenHash: unused,
    touchSession: unused,
    deleteSession: unused,
  },
  now: () => new Date(),
  cookieSecure: true,
})
const document = app.getOpenAPI31Document(openApiInfo)
const target = new URL("../../../packages/contract/openapi.json", import.meta.url)

await Bun.write(target, `${JSON.stringify(document, null, 2)}\n`)
