package com.harness.app.core.repository

import com.harness.app.app.auth.AuthLink
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinkInboxTests {
    private val inbox = LinkInbox<AuthLink>()

    @Test
    fun givenALinkOpenedBeforeAnyReader_whenReading_thenItIsStillThere() = runTest {
        inbox.open(AuthLink.VerifyEmail("111111"))

        assertEquals(AuthLink.VerifyEmail("111111"), inbox.arrivals.first())
    }

    @Test
    fun givenALinkRead_whenReadingAgain_thenItIsGone() = runTest {
        inbox.open(AuthLink.VerifyEmail("111111"))
        inbox.arrivals.first()

        assertNull(withTimeoutOrNull(1) { inbox.arrivals.first() })
    }

    @Test
    fun givenTwoLinksOpened_whenReading_thenOnlyTheLatestIsKept() = runTest {
        inbox.open(AuthLink.VerifyEmail("111111"))
        inbox.open(AuthLink.VerifyEmail("222222"))

        assertEquals(AuthLink.VerifyEmail("222222"), inbox.arrivals.first())
    }

    @Test
    fun givenAKeptLink_whenReadingBeforeAndAfterConsuming_thenItIsThereUntilConsumed() = runTest {
        inbox.keep(AuthLink.VerifyEmail("111111"))

        assertEquals(AuthLink.VerifyEmail("111111"), inbox.keptLinks.first())
        inbox.consumeKept()

        assertNull(withTimeoutOrNull(1) { inbox.keptLinks.first() })
    }
}
