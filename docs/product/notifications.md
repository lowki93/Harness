# Notifications

Available on web, iOS and Android; push on Android only. Decisions: [ADR-0032](../tech/adr/0032-notifications-types-channels-and-settings.md), navigation [ADR-0033](../tech/adr/0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md). Part of the Users features, see [users-login-logout.md](users-login-logout.md).

## What a User gets

A record of activity on their account, shown on a Notifications page in every app, also sent by email and, on Android, as a push. The existing security emails (password changed, email changed, account deleted) are separate: always sent, never switchable, not notifications.

| Type | Created when |
|---|---|
| New sign-in | A new session opens by log in or by sign-in after a password reset. Not for the first session opened by sign-up verification. Names the Device label and time. |
| Device logged out | Another Device ends a session, from the Devices list or by logging out all other Devices (one per Device). Names the logged-out Device and the Device that did it. Logging out of one's own Device creates nothing. |

## Notifications page

- Lists the 50 most recent notifications, newest first; each says what happened, on which Device and when. Older ones are kept but not shown (no pagination yet).
- Unread notifications are marked; the entry point shows the unread count. Showing the page marks everything read. There is no per-item read, delete or dismiss. The count stays current live, see Live unread badge.
- While loading, the list shows 3 static placeholder rows shaped like a notification (no spinner, no visible loading text), announced once as "Loading notifications". Once loaded, the empty state or an error replaces them; they never show beside either.
- With none, an empty state explains what will show there.
- A User only ever sees their own notifications. They are deleted with the User, with settings and push registrations.

## Live unread badge

The unread count on the Notifications tab updates within seconds on web, iOS and Android, while the web tab is open or the mobile app is in the foreground. It is a live update (see [user-profile.md](user-profile.md), Live updates).

- A new notification raises the badge without any action from the User, on every open Device and browser tab.
- Showing the Notifications page on one Device (or tab) drops the badge to 0 on all the User's other open Devices and tabs.
- On the Notifications tab, a new notification appears at the top of the list marked as new, and is read at once: the badge stays at 0, on that Device and the others.
- After a lost connection or a return to the foreground, the badge shows the current count, changes made meanwhile included.
- With no live connection the badge keeps its last value and refreshes on the existing triggers (opening the tab, foreground or focus, Android push). No error or message is shown.
- Display and accessibility are unchanged: hidden at 0, "99+" above 99, accessible name "Notifications, N unread" following the live count. A change never interrupts a screen reader with an announcement.
- Only the User's own signed-in sessions receive their count; a signed-out tab or another User receives nothing, and a session that ends stops receiving it.
- Android push is unchanged and still refreshes the badge.
- Known limit: a notification created at the same instant the User marks all read may be read without the "new" highlight; it stays in the list.

## Navigation

- **iOS and Android**: a native tab bar with Notifications then Settings; the Strava mobile phase adds Activities as the first tab ([ADR-0037](../tech/adr/0037-strava-integration.md) D36, D37), and the app still opens on Settings. The app opens on Settings, so launching does not clear the unread badge on the Notifications tab. Settings is the former signed-in screen plus a Notifications row (between Sign-in & security and Log out) that opens notification settings. The Settings tab icon is the User's profile photo (initials without one) and follows photo changes at once, including from another Device.
- **Web**: a top navigation with Activities, Notifications and Settings tabs, visible at every width, with the unread count on Notifications. After sign-in the User lands on Notifications. Settings is the former signed-in screen plus the same Notifications row.

## Notification settings

- One switch per type per channel (email, push); same on every app, per User. All on by default, for new and existing Users.
- While loading, the screen shows a static placeholder shaped like the settings layout (web: matrix rows; iOS and Android: groups with label and switch-sized rows), with no switches, announced once as "Loading settings". Pattern: [ADR-0036](../tech/adr/0036-static-loading-placeholders-by-default.md).
- Each switch saves at once; if saving fails it returns to its position and an error shows.
- Email off for a type means no email for it; the in-app list is unaffected.
- On iOS the push switches show with a note that push goes to the User's Android Devices.

## Email

Short subject and body (type, Device label, time) and a link to the web Notifications page; no app link. If sending fails the notification still exists and the causing action still succeeds.

## Android push

- Goes to every other signed-in Android Device with a push registration, not the Device whose action caused it. A Device that logs out stops receiving pushes.
- Permission (Android 13+) is asked once, from a card on the first visit to the Notifications tab. If refused, notification settings show a blocked banner linking to system settings; switches stay editable.
- Tapping a push opens the app on the Notifications tab.
- Until the Firebase project is configured nothing is sent and the rest works.

## Accessibility

Tabs, switches, unread markers, badge and permission card have accessible names and states (switch on or off, current tab, unread count), meet the 44 pt / 48 dp / 44 px target and WCAG AA contrast in light and dark.

## Limits and out of scope

- No push on iOS ([known-issues.md](../known-issues.md)) or web.
- No live badge while the mobile app is in the background (it refreshes on return to the foreground) and no badge on the OS app icon.
- No pagination past 50 or expiry; revisit if volume grows.
- Out of scope: announcements, digests, SMS, quiet hours, per-Device push settings, admin broadcast, per-item read or delete.
- Success is shown by tests: a notification appears within seconds of its event and every switch is honoured on its channel; no metrics.
