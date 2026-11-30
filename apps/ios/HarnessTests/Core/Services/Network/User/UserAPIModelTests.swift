import Foundation
import Testing
@testable import Harness

struct UserAPIModelTests {
    @Test func givenMeFixture_whenToModel_thenUserHasEmail() throws {
        let dto = try JSONDecoder().decode(UserAPIModel.self, from: Fixture.data("me"))

        #expect(try dto.toModel() == User(email: "ada@example.com"))
    }
}
