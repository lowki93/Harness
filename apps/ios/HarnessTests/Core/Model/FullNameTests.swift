import Testing
@testable import Harness

struct FullNameTests {
    @Test(arguments: ["Ada Lovelace", "Zoë Müller", "山田 太郎", "A"])
    func givenFreeText_whenInit_thenAcceptsAsTyped(input: String) {
        #expect(FullName(input)?.rawValue == input)
    }

    @Test func givenSurroundingSpaces_whenInit_thenTrims() {
        #expect(FullName("  Ada Lovelace ")?.rawValue == "Ada Lovelace")
    }

    @Test func givenFiftyCharacters_whenInit_thenAccepts() {
        #expect(FullName(String(repeating: "a", count: 50)) != nil)
    }

    @Test func givenFiftyOneCharacters_whenInit_thenRejects() {
        #expect(FullName(String(repeating: "a", count: 51)) == nil)
    }

    @Test(arguments: ["", "   "])
    func givenEmptyAfterTrim_whenInit_thenRejects(input: String) {
        #expect(FullName(input) == nil)
    }
}
