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
}
