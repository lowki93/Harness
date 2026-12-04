import Foundation

/// Turns the resend countdown into the label of the "Resend code" button, from the String Catalog.
struct CountdownFormatter {
    let locale: Locale

    init(locale: Locale = .current) {
        self.locale = locale
    }

    /// "Resend code in 0:42".
    func string(secondsRemaining: Int) -> String {
        let time = String(format: "%d:%02d", secondsRemaining / 60, secondsRemaining % 60)
        let format = String(localized: LocalizedStringResource("verify.resendCountdown", table: "Localizable", locale: locale))
        return String(format: format, locale: locale, time)
    }
}
