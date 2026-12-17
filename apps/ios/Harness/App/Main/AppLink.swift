import URLRouting

/// A link for the signed-in flow, typed like `AppRoute`; each case carries the code of the email it came from (D26).
enum AppLink: Sendable, Equatable {
    /// Email change code, sent to the new address.
    case confirmEmail(VerificationCode)
}

var appLinkRouter: some Parser<URLRequestData, AppLink> {
    OneOf {
        Route(AppLink.confirmEmail) {
            Scheme("https")
            Path { "code-link"; "email-change" }
            codeFragment
        }
    }
}
