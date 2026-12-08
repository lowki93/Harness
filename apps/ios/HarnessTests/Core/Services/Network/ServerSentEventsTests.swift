import Testing
@testable import Harness

struct ServerSentEventsTests {
    private static let data = #"data: {"email":"ada@example.com"}"#

    @Test func givenEventAndDataLines_whenFeed_thenEmitsTheEventOnTheDataLine() {
        var sut = ServerSentEventParser()

        #expect(sut.feed("event: profile") == nil)
        #expect(sut.feed(Self.data) == ServerSentEvent(name: "profile", data: #"{"email":"ada@example.com"}"#))
    }

    @Test func givenPingComment_whenFeed_thenIgnoresIt() {
        var sut = ServerSentEventParser()

        #expect(sut.feed(": ping") == nil)
        #expect(sut.feed("event: profile") == nil)
        #expect(sut.feed(Self.data) != nil)
    }

    /// `AsyncBytes.lines` drops empty lines, so an event must be complete on its `data:` line.
    @Test func givenNoBlankLine_whenFeedTwoEvents_thenBothAreEmitted() {
        var sut = ServerSentEventParser()

        _ = sut.feed("event: profile")
        let first = sut.feed("data: 1")
        _ = sut.feed("event: profile")
        let second = sut.feed("data: 2")

        #expect(first?.data == "1")
        #expect(second?.data == "2")
    }

    @Test func givenBlankLineBetweenEvents_whenFeed_thenItIsHarmless() {
        var sut = ServerSentEventParser()

        _ = sut.feed("event: profile")
        _ = sut.feed("data: 1")
        #expect(sut.feed("") == nil)
        _ = sut.feed("event: profile")
        #expect(sut.feed("data: 2")?.data == "2")
    }

    @Test func givenDataWithoutEventLine_whenFeed_thenNameIsMessage() {
        var sut = ServerSentEventParser()

        #expect(sut.feed("data: x") == ServerSentEvent(name: "message", data: "x"))
    }

    @Test func givenEventName_whenEventIsEmitted_thenTheNextDataLineDoesNotReuseIt() {
        var sut = ServerSentEventParser()

        _ = sut.feed("event: profile")
        _ = sut.feed("data: 1")

        #expect(sut.feed("data: 2")?.name == "message")
    }

    @Test func givenNoSpaceAfterColon_whenFeed_thenValueIsTakenAsIs() {
        var sut = ServerSentEventParser()

        _ = sut.feed("event:profile")

        #expect(sut.feed("data:2") == ServerSentEvent(name: "profile", data: "2"))
    }
}
