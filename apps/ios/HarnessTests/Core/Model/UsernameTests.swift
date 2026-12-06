import Testing
@testable import Harness

struct UsernameTests {
    @Test(arguments: ["kevin_b", "a-b", "abc", "user123", "a1234567890123456789"])
    func givenAllowedCharactersAndLength_whenInit_thenAccepts(input: String) {
        #expect(Username(input)?.rawValue == input)
    }

    @Test func givenUppercase_whenInit_thenLowercases() {
        #expect(Username("Kevin_B")?.rawValue == "kevin_b")
    }

    @Test func givenSurroundingSpaces_whenInit_thenTrims() {
        #expect(Username("  ada  ")?.rawValue == "ada")
    }

    @Test(arguments: ["", "ab", "a12345678901234567890", "has space", "dot.ted", "émile", "a@b"])
    func givenBreakingRule_whenInit_thenRejects(input: String) {
        #expect(Username(input) == nil)
    }
}
