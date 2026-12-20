import Foundation

/// `PasskeyListResponse` of `GET /v1/passkeys`: the app only counts the passkeys, the web manages them (D18).
struct PasskeysResponseAPIModel: Decodable, Sendable {
    let passkeys: [PasskeyAPIModel]
}

/// One `PasskeyItem`; only its presence matters here.
struct PasskeyAPIModel: Decodable, Sendable {
    let id: String
}

extension PasskeysResponseAPIModel: ModelConvertible {
    func toModel() throws -> TwoFactorStatus {
        TwoFactorStatus(passkeyCount: passkeys.count)
    }
}
