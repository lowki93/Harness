import Foundation
import Testing
import URLRouting
@testable import Harness

struct LinkTests {
    private static let host = "https://harness-staging.kevinbudain.fr"

    @Test(arguments: [
        ("verify", Link.auth(.verifyEmail(VerificationCode("482971")!))),
        ("reset", Link.auth(.resetPassword(VerificationCode("482971")!))),
        ("email-change", Link.app(.confirmEmail(VerificationCode("482971")!))),
    ])
    func givenCodeLinkWithSixDigits_whenMatched_thenConvertsToItsLink(flow: String, expected: Link) throws {
        let url = try #require(URL(string: "\(Self.host)/code-link/\(flow)#482971"))

        #expect(try linkRouter.match(url: url) == expected)
    }

    @Test(arguments: [
        "/code-link/verify",
        "/code-link/verify#",
        "/code-link/verify#48297",
        "/code-link/verify#4829711",
        "/code-link/verify#48297a",
        "/code-link/verify#%EF%BC%94%EF%BC%98%EF%BC%92%EF%BC%99%EF%BC%97%EF%BC%91",
        "/code-link/unknown#482971",
        "/code-link#482971",
        "/code-link/verify/extra#482971",
        "/other/verify#482971",
        "/#482971",
    ])
    func givenOtherPathOrBadCode_whenMatched_thenIsRejected(path: String) throws {
        let url = try #require(URL(string: "\(Self.host)\(path)"))

        #expect(throws: (any Error).self) { try linkRouter.match(url: url) }
    }

    @Test func givenURLWithFragment_whenBuildingRequestData_thenCarriesTheFragment() throws {
        let url = try #require(URL(string: "\(Self.host)/code-link/reset#482971"))

        let data = try #require(URLRequestData(url: url))

        #expect(data.fragment == "482971")
    }

    // MARK: - Strava return (D32)

    @Test(arguments: ["staging.example.com", "harness-staging.kevinbudain.fr", "localhost", "a"])
    func givenApprovedReturnOnAnyHost_whenMatched_thenIsAStravaReturn(host: String) throws {
        let url = try #require(URL(string: "harness://\(host)/strava?state=s1&code=c1&scope=read,activity:read_all,activity:write"))

        let expected = Link.strava(StravaReturn(state: "s1", code: "c1", scope: "read,activity:read_all,activity:write", error: nil))
        #expect(try linkRouter.match(url: url) == expected)
    }

    @Test func givenCancelledReturn_whenMatched_thenCarriesTheError() throws {
        let url = try #require(URL(string: "harness://host.example.com/strava?state=s1&error=access_denied"))

        let expected = Link.strava(StravaReturn(state: "s1", code: nil, scope: nil, error: "access_denied"))
        #expect(try linkRouter.match(url: url) == expected)
    }

    @Test func givenReturnWithoutQuery_whenMatched_thenEveryFieldIsMissing() throws {
        let url = try #require(URL(string: "harness://host.example.com/strava"))

        #expect(try linkRouter.match(url: url) == .strava(StravaReturn(state: nil, code: nil, scope: nil, error: nil)))
    }

    @Test(arguments: ["harness://host.example.com/other?code=c1", "harness://host.example.com/strava/extra?code=c1", "harness://host.example.com/?code=c1", "https://host.example.com/strava?code=c1"])
    func givenOtherPathOrScheme_whenMatchedAsStrava_thenIsRejected(address: String) throws {
        let url = try #require(URL(string: address))

        #expect(throws: (any Error).self) { try linkRouter.match(url: url) }
    }

    @Test(arguments: ["verify", "reset", "email-change"])
    func givenCodeLinkOnHarnessScheme_whenMatched_thenIsRejected(flow: String) throws {
        let url = try #require(URL(string: "harness://harness-staging.kevinbudain.fr/code-link/\(flow)#482971"))

        #expect(throws: (any Error).self) { try linkRouter.match(url: url) }
    }
}
