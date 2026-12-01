import Testing
@testable import Harness

struct EmailTests {
    @Test(arguments: ["a@b.co", "ada.lovelace+tag@mail.example.com"])
    func givenValidShape_whenInit_thenCreatesTheEmail(input: String) {
        #expect(Email(input)?.rawValue == input)
    }

    @Test func givenSurroundingWhitespaceAndUppercase_whenInit_thenTrimsAndLowerCases() {
        #expect(Email("  Ada@Example.COM \n")?.rawValue == "ada@example.com")
    }

    @Test(arguments: ["", "   ", "ada", "ada@", "@example.com", "ada@example", "a da@example.com", "ada@@example.com", "ada@exa mple.com", "a@b@c.co",
                              "x@y.z", "a@b.c1", "ada..b@example.com", "a!b@example.com", "é@example.com", "ada@-x.com", ".ada@example.com", "ada.@example.com"])
    func givenInvalidShape_whenInit_thenIsNil(input: String) {
        #expect(Email(input) == nil)
    }

    @Test func givenTwoSpellings_whenInit_thenAreEqual() {
        #expect(Email("Ada@Example.com") == Email("ada@example.com "))
    }

    @Test func given254Characters_whenInit_thenIsValid() {
        let input = String(repeating: "a", count: 254 - "@b.co".count) + "@b.co"
        #expect(input.utf16.count == 254)
        #expect(Email(input) != nil)
    }

    @Test func given255Characters_whenInit_thenIsNil() {
        let input = String(repeating: "a", count: 255 - "@b.co".count) + "@b.co"
        #expect(input.utf16.count == 255)
        #expect(Email(input) == nil)
    }
}
