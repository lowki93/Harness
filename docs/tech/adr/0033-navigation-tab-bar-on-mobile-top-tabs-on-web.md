# 0033 - Navigation: tab bar on mobile, top tabs on web

**Status:** Accepted
**Date:** 2026-12-13

## Context

The signed-in screen was the only signed-in destination. Notifications ([ADR-0032](0032-notifications-types-channels-and-settings.md)) add a second one that must be one tap away with an unread count.

## Decision

- **Mobile (D15, D17).** iOS and Android get a native tab bar (SwiftUI `TabView`, Material 3 `NavigationBar`) with two tabs in order today: Notifications, then Settings. The tab bar is designed with three tabs, Activities, Notifications then Settings ([ADR-0037](0037-strava-integration.md) D36, D37). The Activities tab ships with the mobile Strava work item; until then the built apps show Notifications and Settings. Settings is the former signed-in home, plus a Notifications row opening the notification settings. The app opens on Settings (also once Activities is added); the unread count is a badge on the Notifications tab; notifications are marked read when the Notifications tab is shown.
- **Settings tab icon.** The User's profile photo (initials fallback) at tab-icon size, kept in sync with profile changes, including those from other Devices via [ADR-0030](0030-live-profile-updates-over-sse.md).
- **Web (D29).** A top navigation with three visible tabs, Activities, Notifications and Settings (profile photo), at every width, no hamburger. After sign-in the web app lands on Notifications. Settings is the former signed-in home plus a Notifications row.
- **Android push tap (D19).** Opens the app on the Notifications tab.

## Rationale

Opening mobile on Notifications would mark everything read at launch and make the badge useless, so mobile keeps today's landing. On web there is no such constraint, and the owner wants recent activity first. Three entries fit on a phone, and a hamburger would hide the unread count.

## Consequences

- The profile state feeds the tab icon as well as the Settings screen.
- Product docs that called the home the "signed-in screen" now mean the Settings tab.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Created. Supersedes the work item's D18 (web links on the home) with D29. |
| 2026-12-17 | Web top navigation gains an Activities tab between Notifications and Settings, see [0037](0037-strava-integration.md) (D10) |
| 2026-12-17 | Web tab order changed to Activities, Notifications, Settings ([0037](0037-strava-integration.md) D36); the landing tab stays Notifications |
| 2026-12-17 | Mobile tab bar designed with Activities first (Activities, Notifications, Settings); mockups only, built in the mobile Strava work item ([0037](0037-strava-integration.md) D36, D37, D6); still opens on Settings |
