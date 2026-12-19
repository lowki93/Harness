package com.harness.app.app

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.main.AppLink
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinkTests {
    private val base = "https://harness-staging.kevinbudain.fr"

    @Test
    fun givenVerifyPathWithSixDigits_whenParsing_thenIsAVerifyEmailLink() {
        assertEquals(Link.Auth(AuthLink.VerifyEmail("123456")), Link.parse("$base/code-link/verify#123456"))
    }

    @Test
    fun givenResetPathWithSixDigits_whenParsing_thenIsAResetPasswordLink() {
        assertEquals(Link.Auth(AuthLink.ResetPassword("042517")), Link.parse("$base/code-link/reset#042517"))
    }

    @Test
    fun givenEmailChangePathWithSixDigits_whenParsing_thenIsAConfirmEmailLink() {
        assertEquals(Link.App(AppLink.ConfirmEmail("999000")), Link.parse("$base/code-link/email-change#999000"))
    }

    @Test
    fun givenACodeLinkPathWithABadCode_whenLookingForAMalformedLink_thenNamesItsFlow() {
        assertEquals(Link.Auth(AuthLink.Malformed(AuthLink.Malformed.Flow.VerifyEmail)), Link.malformed("$base/code-link/verify#4829"))
        assertEquals(Link.Auth(AuthLink.Malformed(AuthLink.Malformed.Flow.ResetPassword)), Link.malformed("$base/code-link/reset"))
        assertEquals(Link.App(AppLink.Malformed), Link.malformed("$base/code-link/email-change#12 34 56"))
    }

    @Test
    fun givenAnUnknownCodeLinkPath_whenLookingForAMalformedLink_thenHasNoFlow() {
        assertEquals(Link.Auth(AuthLink.Malformed(null)), Link.malformed("$base/code-link/other#123456"))
    }

    @Test
    fun givenAnotherUrl_whenLookingForAMalformedLink_thenIsNull() {
        assertNull(Link.malformed("$base/other/verify#123"))
        assertNull(Link.malformed(null))
    }

    @Test
    fun givenAnotherPath_whenParsing_thenIsNull() {
        assertNull(Link.parse("$base/code-link/other#123456"))
        assertNull(Link.parse("$base/other/verify#123456"))
        assertNull(Link.parse("$base/code-link/verify/extra#123456"))
        assertNull(Link.parse("$base/code-link/#123456"))
        assertNull(Link.parse("$base/#123456"))
    }

    @Test
    fun givenACodeThatIsNotExactlySixDigits_whenParsing_thenIsNull() {
        assertNull(Link.parse("$base/code-link/verify#12345"))
        assertNull(Link.parse("$base/code-link/verify#1234567"))
        assertNull(Link.parse("$base/code-link/verify#12345a"))
        assertNull(Link.parse("$base/code-link/verify#"))
        assertNull(Link.parse("$base/code-link/verify"))
    }

    @Test
    fun givenNullOrMalformedUrl_whenParsing_thenIsNull() {
        assertNull(Link.parse(null))
        assertNull(Link.parse(""))
        assertNull(Link.parse("not a url ## %%"))
    }

    @Test
    fun givenThePushTapAction_whenReadingTheAction_thenOpensTheNotificationsTab() {
        assertEquals(Link.App(AppLink.OpenNotifications), Link.fromAction(Link.OPEN_NOTIFICATIONS_ACTION))
    }

    @Test
    fun givenAnotherOrNoAction_whenReadingTheAction_thenIsNull() {
        assertNull(Link.fromAction("android.intent.action.MAIN"))
        assertNull(Link.fromAction(null))
    }

    @Test
    fun givenTheSecondFactorReturnWithACode_whenParsing_thenIsAHandoffLink() {
        assertEquals(Link.Auth(AuthLink.SecondFactorHandoff("hand_abc-123")), Link.parse("harness://second-factor?code=hand_abc-123"))
    }

    @Test
    fun givenTheSecondFactorReturnWithOtherQueryParameters_whenParsing_thenReadsTheCode() {
        assertEquals(Link.Auth(AuthLink.SecondFactorHandoff("hand_abc123")), Link.parse("harness://second-factor?x=1&code=hand_abc123"))
    }

    @Test
    fun givenTheSecondFactorReturnWithoutAUsableCode_whenParsing_thenIsNull() {
        assertNull(Link.parse("harness://second-factor"))
        assertNull(Link.parse("harness://second-factor?code="))
        assertNull(Link.parse("harness://second-factor?other=1"))
        assertNull(Link.parse("harness://second-factor?code=has space"))
        assertNull(Link.parse("harness://second-factor?code=" + "a".repeat(129)))
    }

    @Test
    fun givenAnotherCustomSchemeHostOrScheme_whenParsing_thenIsNull() {
        assertNull(Link.parse("harness://other?code=hand_abc123"))
        assertNull(Link.parse("other://second-factor?code=hand_abc123"))
        assertNull(Link.parse("https://harness-staging.kevinbudain.fr/second-factor?code=hand_abc123"))
    }

    @Test
    fun givenTheSecondFactorReturn_whenLookingForAMalformedLink_thenIsNull() {
        assertNull(Link.malformed("harness://second-factor?code=hand_abc123"))
    }
}
