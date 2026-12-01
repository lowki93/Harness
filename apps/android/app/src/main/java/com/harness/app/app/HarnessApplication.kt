package com.harness.app.app

import android.app.Application

/** Owns the one [AppDependencies] of the process, so the session storage and repositories outlive activities. */
class HarnessApplication : Application() {
    internal val dependencies: AppDependencies by lazy { AppDependencies(this) }
}
