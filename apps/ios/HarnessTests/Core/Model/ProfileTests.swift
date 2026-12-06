import Testing
@testable import Harness

struct ProfileTests {
    @Test func givenFullName_whenInitials_thenFirstLettersOfFirstTwoWords() {
        #expect(Profile.fixture(fullName: "ada king lovelace").initials == "AK")
    }

    @Test func givenSingleWordFullName_whenInitials_thenOneLetter() {
        #expect(Profile.fixture(fullName: "plato").initials == "P")
    }

    @Test func givenNoFullName_whenInitials_thenFirstLetterOfUsername() {
        #expect(Profile.fixture(username: "kevin_b", fullName: nil).initials == "K")
    }

    @Test func givenNoFullNameNorUsername_whenInitials_thenFirstLetterOfEmail() {
        #expect(Profile.fixture(email: "ada@example.com", username: nil, fullName: nil).initials == "A")
    }

    @Test func givenOnlyEmail_whenInit_thenHasNoProfileFields() {
        let sut = Profile(email: "ada@example.com")

        #expect(sut.username == nil)
        #expect(sut.fullName == nil)
        #expect(sut.avatarURL == nil)
    }
}
