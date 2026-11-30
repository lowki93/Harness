import Testing
@testable import Harness

struct PasswordTests {
    @Test func givenTheSignUpRule_thenItIs8To128() {
        #expect(Password.minimumLength == 8)
        #expect(Password.maximumLength == 128)
    }

    @Test(arguments: [(7, false), (8, true), (128, true), (129, false)])
    func givenLength_whenInitNew_thenFollowsTheSignUpRule(length: Int, isValid: Bool) {
        let input = String(repeating: "a", count: length)
        #expect((Password(new: input) != nil) == isValid)
    }

    @Test func givenNewPassword_whenInit_thenKeepsItUntouched() {
        #expect(Password(new: " Secret 123 ")?.rawValue == " Secret 123 ")
    }

    @Test func givenMultiCodeUnitCharacters_whenInitNew_thenCountsUTF16LikeTheAPI() {
        // 😀 is one Character but two UTF-16 code units, as in the server's JS length.
        #expect(Password(new: String(repeating: "😀", count: 3) + "a") == nil)
        #expect(Password(new: String(repeating: "😀", count: 4)) != nil)
        #expect(Password(new: String(repeating: "😀", count: 64)) != nil)
        #expect(Password(new: String(repeating: "😀", count: 65)) == nil)
    }

    @Test(arguments: [(0, false), (1, true), (128, true), (129, false)])
    func givenLength_whenInitExisting_thenAcceptsOneTo128(length: Int, isValid: Bool) {
        let input = String(repeating: "a", count: length)
        #expect((Password(existing: input) != nil) == isValid)
    }

    @Test func givenShortPassword_whenInitExisting_thenDoesNotApplyTheSignUpMinimum() {
        #expect(Password(existing: "abc")?.rawValue == "abc")
    }
}
