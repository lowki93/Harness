import URLRouting

/// What Strava appended to the `harness://…/strava` return, as sent: approved (`code`, `scope`) or cancelled (`error`).
/// Nothing is judged here; the pending authorization checks `state` and the rest (D10, D32).
struct StravaReturn: Sendable, Equatable {
    let state: String?
    let code: String?
    let scope: String?
    let error: String?
}

/// `harness://<any host>/strava?…`: the host only has to satisfy Strava's callback domain, and the environment picker
/// switches the API host at runtime, so it is not matched (D32). Any other `harness://` path is not a Strava return.
var stravaLinkRouter: some Parser<URLRequestData, StravaReturn> {
    Route(StravaReturn.init) {
        Scheme("harness")
        Path { "strava" }
        StravaReturnQuery()
    }
}

/// The four optional parameters of a Strava return; any of them may be missing.
private struct StravaReturnQuery: Parser {
    func parse(_ input: inout URLRequestData) throws -> (String?, String?, String?, String?) {
        (value("state", in: input), value("code", in: input), value("scope", in: input), value("error", in: input))
    }

    private func value(_ name: String, in input: URLRequestData) -> String? {
        guard let first = input.query[name]?.first, let text = first else { return nil }
        return String(text)
    }
}
