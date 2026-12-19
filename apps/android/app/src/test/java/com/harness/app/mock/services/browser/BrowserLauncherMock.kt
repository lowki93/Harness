package com.harness.app.mock.services.browser

import com.harness.app.core.services.browser.BrowserLauncher

/** Records each URL it is asked to open; [canOpen] false plays a device with no browser. */
internal class BrowserLauncherMock(private val canOpen: Boolean = true) : BrowserLauncher {
    private val recordedUrls = mutableListOf<String>()
    val urls: List<String> get() = recordedUrls

    override fun open(url: String): Boolean {
        recordedUrls += url
        return canOpen
    }
}
