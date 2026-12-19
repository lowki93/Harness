package com.harness.app.core.model

/** What the live profile stream carries: a new [Profile], or the payload-less signal that notifications changed (ADR-0030). */
internal sealed interface ProfileStreamEvent {
    data class Profile(val profile: com.harness.app.core.model.Profile) : ProfileStreamEvent

    data object NotificationsChanged : ProfileStreamEvent
}
