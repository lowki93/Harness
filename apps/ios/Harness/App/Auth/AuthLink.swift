import URLRouting

/// A link for the signed-out flow, typed like `AuthRoute`; each case carries the code of the email it came from (D26).
enum AuthLink: Sendable, Equatable {
    /// Sign-up or unverified log-in code.
    case verifyEmail(VerificationCode)
    /// Password reset code.
    case resetPassword(VerificationCode)
}

var authLinkRouter: some Parser<URLRequestData, AuthLink> {
    OneOf {
        Route(AuthLink.verifyEmail) {
            Scheme("https")
            Path { "code-link"; "verify" }
            codeFragment
        }
        Route(AuthLink.resetPassword) {
            Scheme("https")
            Path { "code-link"; "reset" }
            codeFragment
        }
    }
}
