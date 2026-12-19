/// What sign up and log in come to for the person: signed in, or a code to enter first (D30).
enum AuthOutcome: Sendable, Equatable {
    case signedIn
    /// No session yet: the Check your email screen takes over, for this email.
    case verificationRequired(email: String)
    /// The password was right but a second factor is due: the second-factor screen takes over (D14).
    case secondFactorRequired
    /// A reset for a user with two-factor sets the password and signs nobody in: back to Log in (D10).
    case passwordChanged
}

/// The answer of sign up and unverified log in: where the code went and the token that binds the next calls to this attempt (D19).
/// Held in memory only (D26); never prints the token.
struct PendingVerification: Sendable, Hashable {
    let email: String
    let token: String
}

extension PendingVerification: CustomStringConvertible, CustomDebugStringConvertible {
    var description: String { "PendingVerification(email: \(email), token: redacted)" }
    var debugDescription: String { description }
}

/// What the log-in call answered: `200` is a session, `202` is a code to enter first (D30).
enum LogInResult: Sendable, Equatable {
    case session(Session)
    case verificationRequired(PendingVerification)
    /// `202` with a `secondFactorToken`: no session yet.
    case secondFactorRequired(PendingSecondFactor)
}

/// The answer of a log in that needs a second factor: the token that binds the next calls to this attempt (D14).
/// Held in memory only (D26); never prints the token.
struct PendingSecondFactor: Sendable, Hashable {
    let token: String
}

extension PendingSecondFactor: CustomStringConvertible, CustomDebugStringConvertible {
    var description: String { "PendingSecondFactor(token: redacted)" }
    var debugDescription: String { description }
}

/// What the password-reset confirm call answered: `200` is a new session, `204` is a password changed with no session (D10).
enum PasswordResetResult: Sendable, Equatable {
    case session(Session)
    case passwordChanged
}

/// The answer of the password-reset request: the address the code went to (or would have, for an unknown one) and the token for the confirm call.
/// Held in memory only; never prints the token.
struct PendingPasswordReset: Sendable, Hashable {
    let email: String
    let token: String
}

extension PendingPasswordReset: CustomStringConvertible, CustomDebugStringConvertible {
    var description: String { "PendingPasswordReset(email: \(email), token: redacted)" }
    var debugDescription: String { description }
}
