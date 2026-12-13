package com.harness.app.core.model

internal enum class NotificationChannel { Email, Push }

internal data class ChannelSwitches(val email: Boolean, val push: Boolean) {
    operator fun get(channel: NotificationChannel): Boolean = when (channel) {
        NotificationChannel.Email -> email
        NotificationChannel.Push -> push
    }

    fun with(channel: NotificationChannel, enabled: Boolean): ChannelSwitches = when (channel) {
        NotificationChannel.Email -> copy(email = enabled)
        NotificationChannel.Push -> copy(push = enabled)
    }
}

/** The 2 x 2 matrix: each notification type by channel. The API saves it whole. */
internal data class NotificationSettings(val newSignIn: ChannelSwitches, val deviceLoggedOut: ChannelSwitches) {
    operator fun get(type: NotificationType): ChannelSwitches = when (type) {
        NotificationType.NewSignIn -> newSignIn
        NotificationType.DeviceLoggedOut -> deviceLoggedOut
    }

    fun with(type: NotificationType, channel: NotificationChannel, enabled: Boolean): NotificationSettings = when (type) {
        NotificationType.NewSignIn -> copy(newSignIn = newSignIn.with(channel, enabled))
        NotificationType.DeviceLoggedOut -> copy(deviceLoggedOut = deviceLoggedOut.with(channel, enabled))
    }

    companion object {
        /** Every switch on: what a User who never opened the settings has. */
        val AllOn = NotificationSettings(ChannelSwitches(email = true, push = true), ChannelSwitches(email = true, push = true))
    }
}
