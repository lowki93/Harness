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

        #expect(try Link.router.match(url: url) == expected)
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

        #expect(throws: (any Error).self) { try Link.router.match(url: url) }
    }

    @Test func givenURLWithFragment_whenBuildingRequestData_thenCarriesTheFragment() throws {
        let url = try #require(URL(string: "\(Self.host)/code-link/reset#482971"))

        let data = try #require(URLRequestData(url: url))

        #expect(data.fragment == "482971")
    }

    @Test func givenLink_whenPrinted_thenGivesBackTheCodeLinkPath() throws {
        let link = Link.auth(.resetPassword(try #require(VerificationCode("482971"))))

        let data = try Link.router.print(link)

        #expect(data.path == ["code-link", "reset"])
        #expect(data.fragment == "482971")
    }
}
