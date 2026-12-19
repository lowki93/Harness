/// Whether the user's second factor is on: it is as soon as one passkey is registered (D3).
struct TwoFactorStatus: Sendable, Hashable {
    let passkeyCount: Int

    var isEnabled: Bool { passkeyCount > 0 }
}
