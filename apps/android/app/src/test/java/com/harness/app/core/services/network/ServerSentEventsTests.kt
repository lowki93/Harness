package com.harness.app.core.services.network

import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private const val DATA = """{"email":"ada@example.com","username":"ada","fullName":null,"avatarUrl":null}"""

@RunWith(Enclosed::class)
class ServerSentEventsTests {

    class Parsing {
        @Test
        fun givenAnEventAndItsDataLine_whenParsing_thenEmitsTheNamedEvent() = runTest {
            val events = flowOf("event: profile", "data: $DATA", "").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("profile", DATA)), events)
        }

        @Test
        fun givenNoBlankLine_whenParsing_thenEmitsOnTheDataLine() = runTest {
            val events = flowOf("event: profile", "data: $DATA").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("profile", DATA)), events)
        }

        @Test
        fun givenPingComments_whenParsing_thenIgnoresThem() = runTest {
            val events = flowOf(": ping", "", "event: profile", "data: $DATA", ": ping").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("profile", DATA)), events)
        }

        @Test
        fun givenTwoEvents_whenParsing_thenEmitsBothInOrder() = runTest {
            val events = flowOf("event: profile", "data: one", "", "event: profile", "data: two", "").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("profile", "one"), ServerSentEvent("profile", "two")), events)
        }

        @Test
        fun givenDataWithoutAnEventLine_whenParsing_thenTheEventIsMessage() = runTest {
            val events = flowOf("data: hello").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("message", "hello")), events)
        }

        @Test
        fun givenAnEventLineAfterABlankLine_whenParsing_thenTheNameDoesNotLeakToTheNextEvent() = runTest {
            val events = flowOf("event: profile", "", "data: orphan").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("message", "orphan")), events)
        }

        @Test
        fun givenNoSpaceAfterTheColon_whenParsing_thenTheValueIsTheRest() = runTest {
            val events = flowOf("event:profile", "data:$DATA").serverSentEvents().toList()

            assertEquals(listOf(ServerSentEvent("profile", DATA)), events)
        }
    }
}
