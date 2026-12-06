import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createProfileService } from "../../../src/identity/services/profile-service"
import { setup } from "./support"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const profileSetup = async () => {
  const harness = setup()
  const profiles = createProfileService({ users: harness.userRepository })
  const signUpAs = async (email: string) => {
    const signedUp = await harness.signUpAndVerify({ email, password: "correct horse" })
    const authenticated = await harness.sessionService.authenticate(signedUp.token)
    if (!authenticated.ok) throw new Error("unexpected")
    return authenticated.session.userId
  }
  return { ...harness, profiles, signUpAs }
}

describe("ProfileService.update username", () => {
  test("stores the username trimmed and lower-cased", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")

    const result = await profiles.update({ userId, username: "  Kevin_B ", fullName: null })

    expect(result).toMatchObject({ ok: true, profile: { username: "kevin_b" } })
  })

  test.each(["ab", "a".repeat(21), "kev in", "kévin", "kevin!"])("rejects %j as invalid_input and writes nothing", async (username) => {
    const { profiles, signUpAs, userRepository } = await profileSetup()
    const userId = await signUpAs("ada@example.com")
    await profiles.update({ userId, username: "first", fullName: "Before" })

    const result = await profiles.update({ userId, username, fullName: "After" })

    expect(result).toEqual({ ok: false, code: "invalid_input" })
    expect(await userRepository.findProfile(userId)).toMatchObject({ username: "first", fullName: "Before" })
  })

  test("accepts the boundary lengths 3 and 20", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")

    expect(await profiles.update({ userId, username: "abc", fullName: null })).toMatchObject({ ok: true })
    expect(await profiles.update({ userId, username: "a".repeat(20), fullName: null })).toMatchObject({ ok: true })
  })

  test("answers username_taken for a name held by another user in any case, and writes nothing", async () => {
    const { profiles, signUpAs, userRepository } = await profileSetup()
    const ada = await signUpAs("ada@example.com")
    const grace = await signUpAs("grace@example.com")
    await profiles.update({ userId: ada, username: "kevin_b", fullName: null })

    const result = await profiles.update({ userId: grace, username: "KEVIN_B", fullName: "Grace" })

    expect(result).toEqual({ ok: false, code: "username_taken" })
    expect(await userRepository.findProfile(grace)).toMatchObject({ username: null, fullName: null })
  })

  test.each([
    "admin", "administrator", "root", "system", "support", "help", "security", "staff", "moderator", "official",
    "harness", "api", "www", "me", "null", "undefined",
  ])("answers username_taken for the reserved name %s", async (username) => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")

    const result = await profiles.update({ userId, username: username.toUpperCase(), fullName: null })

    expect(result).toEqual({ ok: false, code: "username_taken" })
  })

  test("changing the username frees the old one for another user", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const ada = await signUpAs("ada@example.com")
    const grace = await signUpAs("grace@example.com")
    await profiles.update({ userId: ada, username: "kevin_b", fullName: null })
    await profiles.update({ userId: ada, username: "kevin_c", fullName: null })

    const result = await profiles.update({ userId: grace, username: "kevin_b", fullName: null })

    expect(result).toMatchObject({ ok: true, profile: { username: "kevin_b" } })
  })

  test.each([null, "", "   "])("clears the username when given %j", async (username) => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")
    await profiles.update({ userId, username: "kevin_b", fullName: null })

    const result = await profiles.update({ userId, username, fullName: null })

    expect(result).toMatchObject({ ok: true, profile: { username: null } })
  })

  test("saving one's own username in another case succeeds", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")
    await profiles.update({ userId, username: "kevin_b", fullName: null })

    const result = await profiles.update({ userId, username: "Kevin_B", fullName: null })

    expect(result).toMatchObject({ ok: true, profile: { username: "kevin_b" } })
  })
})

describe("ProfileService.update full name", () => {
  test("stores the full name trimmed, in any script", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")

    const result = await profiles.update({ userId, username: null, fullName: "  山田 太郎 " })

    expect(result).toMatchObject({ ok: true, profile: { fullName: "山田 太郎" } })
  })

  test("counts code points, so 50 emoji pass and 51 fail", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")

    expect(await profiles.update({ userId, username: null, fullName: "😀".repeat(50) })).toMatchObject({ ok: true })
    expect(await profiles.update({ userId, username: null, fullName: "😀".repeat(51) })).toEqual({
      ok: false,
      code: "invalid_input",
    })
  })

  test.each([null, "", "  "])("clears the full name when given %j", async (fullName) => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")
    await profiles.update({ userId, username: null, fullName: "Ada" })

    const result = await profiles.update({ userId, username: null, fullName })

    expect(result).toMatchObject({ ok: true, profile: { fullName: null } })
  })

  test("an invalid full name saves neither field", async () => {
    const { profiles, signUpAs, userRepository } = await profileSetup()
    const userId = await signUpAs("ada@example.com")

    const result = await profiles.update({ userId, username: "kevin_b", fullName: "x".repeat(51) })

    expect(result).toEqual({ ok: false, code: "invalid_input" })
    expect(await userRepository.findProfile(userId)).toMatchObject({ username: null, fullName: null })
  })
})

describe("ProfileService.update logging", () => {
  test("logs profile_updated with the user id only", async () => {
    const { profiles, signUpAs } = await profileSetup()
    const userId = await signUpAs("ada@example.com")
    logged.mockClear()

    await profiles.update({ userId, username: "kevin_b", fullName: "Kevin Bacon" })

    const lines = logged.mock.calls.map(([line]) => String(line))
    const line = lines.find((entry) => entry.includes("profile_updated"))
    expect(line).toBeDefined()
    expect(JSON.parse(line ?? "{}")).toMatchObject({ message: "profile_updated", user_id: userId })
    expect(lines.join("\n")).not.toContain("kevin_b")
    expect(lines.join("\n")).not.toContain("Kevin Bacon")
  })
})
