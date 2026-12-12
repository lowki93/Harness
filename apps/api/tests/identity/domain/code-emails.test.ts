import { describe, expect, test } from "bun:test"

import { emailChangeCodeEmail } from "../../../src/identity/domain/account"
import { passwordResetEmail } from "../../../src/identity/domain/password-reset"
import { verificationEmail } from "../../../src/identity/domain/verification"

const appBaseUrl = "https://harness.example.com"

describe("code emails carry the link that prefills the code", () => {
  test("sign-up code: /code-link/verify with the code in the fragment", () => {
    const message = verificationEmail({ to: "ada@example.com", code: "123456", appBaseUrl })
    expect(message.variables).toMatchObject({ code: "123456", link: "https://harness.example.com/code-link/verify#123456" })
  })

  test("password reset code: /code-link/reset with the code in the fragment", () => {
    const message = passwordResetEmail({ to: "ada@example.com", code: "654321", appBaseUrl })
    expect(message.variables).toMatchObject({ code: "654321", link: "https://harness.example.com/code-link/reset#654321" })
  })

  test("email change code: /code-link/email-change with the code in the fragment", () => {
    const message = emailChangeCodeEmail({ to: "ada@example.com", code: "246810", appBaseUrl })
    expect(message.variables).toMatchObject({ code: "246810", link: "https://harness.example.com/code-link/email-change#246810" })
  })

  test("the link carries no token or query", () => {
    const { variables } = verificationEmail({ to: "ada@example.com", code: "123456", appBaseUrl })
    expect(Object.keys(variables).sort()).toEqual(["code", "expiresInMinutes", "link"])
    expect(JSON.stringify(variables)).not.toContain("?")
  })
})
