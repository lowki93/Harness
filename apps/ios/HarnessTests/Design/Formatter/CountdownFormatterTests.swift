import Foundation
import Testing
@testable import Harness

struct CountdownFormatterTests {
    let english = CountdownFormatter(locale: Locale(identifier: "en"))
    let french = CountdownFormatter(locale: Locale(identifier: "fr"))

    @Test(arguments: [
        (60, "Resend code in 1:00", "Renvoyer le code dans 1:00"),
        (42, "Resend code in 0:42", "Renvoyer le code dans 0:42"),
        (9, "Resend code in 0:09", "Renvoyer le code dans 0:09"),
        (1, "Resend code in 0:01", "Renvoyer le code dans 0:01"),
    ] as [(Int, String, String)])
    func givenSecondsRemaining_whenString_thenReturnsEnglishAndFrenchCopy(seconds: Int, en: String, fr: String) {
        #expect(english.string(secondsRemaining: seconds) == en)
        #expect(french.string(secondsRemaining: seconds) == fr)
    }
}
