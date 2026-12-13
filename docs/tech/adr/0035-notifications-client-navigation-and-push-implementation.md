# 0035 - Notifications clients: web routes, iOS tab bar and Android tab bar with push

**Status:** Accepted
**Date:** 2026-12-13

## Context

[ADR-0033](0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md) decides the navigation shape. This ADR records how each client builds it, after [ADR-0017](0017-ios-app-layout.md) and [ADR-0018](0018-android-app-layout.md).

## Decision

**Web (D37).** `/notifications` is the signed-in landing route (new `resolveRoute` fallback); `/settings` holds today's `/` content; `/settings/notifications` opens the settings matrix. Existing pages keep their paths and go Back to `/settings`. The hand-rolled router stays. New components: top navigation, switch, badge.

**iOS (D38).** SwiftRouting `TabRouter`, one stack per tab: Notifications has its own, Settings keeps today's `AppRoute` stack. New `NotificationEndpoint`, `NotificationNetworkService`, `NotificationRepository` on the existing pattern. The tab avatar is rendered to a `UIImage` (SwiftUI tab items take template images only). No push code on iOS.

**Android (D39).** Material 3 `NavigationBar` with one `Router` per tab. Firebase in the version catalog; the google-services plugin is applied only when `app/google-services.json` exists (gitignored), so CI and forks build without push; an uninitialised `FirebaseApp` means push unavailable. `POST_NOTIFICATIONS` permission; a `FirebaseMessagingService` sends the token via `PUT /push-registration` and on refresh; a push tap reaches the Notifications tab via `onNewIntent`.

## Rationale

Smallest route change for web; the house navigation library on iOS; conditional plugin keeps CI green without the owner's Firebase file.

## Consequences

- A build with `google-services.json` and one without behave differently by design.
- Old web bookmarks to `/` now land on Notifications after sign-in.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Created |
