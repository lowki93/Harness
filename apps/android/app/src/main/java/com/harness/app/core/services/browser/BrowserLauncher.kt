package com.harness.app.core.services.browser

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * Opens a web page in the User's browser (D26, ADR-0038): the passkey runs there, on the web origin, and the page hands the app back with
 * `harness://second-factor?code=…`. A seam, so view models are tested without Android.
 */
internal interface BrowserLauncher {
    /** `false` when no app can open [url]; nothing was opened then. */
    fun open(url: String): Boolean
}

internal class AndroidBrowserLauncher(context: Context) : BrowserLauncher {
    private val applicationContext = context.applicationContext

    override fun open(url: String): Boolean {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            applicationContext.startActivity(intent)
            true
        } catch (error: ActivityNotFoundException) {
            false
        }
    }
}
