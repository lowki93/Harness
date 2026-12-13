package com.harness.app.app.main

/**
 * Screens of the Settings tab's stack (D59). Routes carry no data: Confirm email reads the pending change from the
 * repository (D27). The Notifications tab has a single screen and no route.
 */
internal enum class AppRoute { Home, ChangePassword, ChangeEmail, ConfirmEmail, DeleteUser, Devices, NotificationSettings, Profile, Security }

/** The single screen of the Notifications tab, which has its own [com.harness.app.app.Router] like the Settings tab (D39). */
internal enum class NotificationsRoute { List }
