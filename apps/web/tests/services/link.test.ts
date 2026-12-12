import { describe, expect, test } from "vitest"
import { parseLink } from "../../src/services/link"

const at = (pathname: string, hash: string) => ({ pathname, hash })

describe("parseLink", () => {
  test("maps /code-link/verify with a 6-digit fragment to the verifyEmail auth link", () => {
    expect(parseLink(at("/code-link/verify", "#482971"))).toEqual({ kind: "auth", link: { kind: "verifyEmail", code: "482971" } })
  })

  test("maps /code-link/reset to the resetPassword auth link", () => {
    expect(parseLink(at("/code-link/reset", "#000123"))).toEqual({ kind: "auth", link: { kind: "resetPassword", code: "000123" } })
  })

  test("maps /code-link/email-change to the confirmEmail app link", () => {
    expect(parseLink(at("/code-link/email-change", "#482971"))).toEqual({ kind: "app", link: { kind: "confirmEmail", code: "482971" } })
  })

  test.each(["", "#", "#12345", "#1234567", "#12345a", "#12 456", "#abcdef"])("ignores the fragment %j", (hash) => {
    expect(parseLink(at("/code-link/verify", hash))).toBeUndefined()
  })

  test.each(["/code-link", "/code-link/", "/code-link/other", "/code-link/verify/extra", "/login", "/"])("ignores the path %j", (pathname) => {
    expect(parseLink(at(pathname, "#482971"))).toBeUndefined()
  })
})
