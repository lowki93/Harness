import Testing
@testable import Harness

struct VerificationCodeTests {
    @Test(arguments: ["123456", "000000", "987654"])
    func givenSixDigits_whenInit_thenIsValid(input: String) {
        #expect(VerificationCode(input)?.rawValue == input)
    }

    @Test(arguments: ["", "12345", "1234567", "12345a", "12 456", "123-456", "١٢٣٤٥٦"])
    func givenAnythingButSixDigits_whenInit_thenIsNil(input: String) {
        #expect(VerificationCode(input) == nil)
    }

    @Test(arguments: [
        ("123456", "123456"),
        ("12 34-56", "123456"),
        ("1234567890", "123456"),
        ("Code: 482 971", "482971"),
        ("abc", ""),
        ("a1b2", "12"),
        ("١٢٣", ""),
    ])
    func givenPastedText_whenSanitized_thenKeepsOnlyDigitsCappedAtSix(input: String, expected: String) {
        #expect(VerificationCode.sanitized(input) == expected)
    }
}
