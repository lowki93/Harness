package com.harness.app.app

import android.app.Application
import com.harness.app.core.services.push.PushNotificationPresenter

/** Owns the one [AppDependencies] of the process, so the session storage and repositories outlive activities. */
class HarnessApplication : Application() {
    internal val dependencies: AppDependencies by lazy { AppDependencies(this) }

    override fun onCreate() {
        super.onCreate()
        PushNotificationPresenter.createChannel(this)
    }
}
