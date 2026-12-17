# Strava

Shipped on API and web; iOS and Android are being built under [ADR-0038](../tech/adr/0038-strava-on-ios-and-android.md) and follow the web behaviour below, with the mobile differences in "On iOS and Android". Decisions: [ADR-0037](../tech/adr/0037-strava-integration.md), [ADR-0038](../tech/adr/0038-strava-on-ios-and-android.md). Navigation context: [ADR-0033](../tech/adr/0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md).

## What a User gets

A User who trains with Strava connects their Strava account to Harness once (a **Strava connection**), sees their 30 most recent Strava activities, and adds an activity by hand that is created directly on Strava. They can disconnect at any time.

## Activities tab

A top tab on web, **Activities** at `/activities`, first of the three (Activities, Notifications, Settings). Connect, disconnect, the list and "Add activity" all live on that page.

The page has three states:

| State | What shows |
|---|---|
| Not configured | "Strava is not available." No button, no error. |
| Not connected | A short explanation and Strava's official "Connect with Strava" button. |
| Connected | "Connected to Strava" under the page title, the activity list, and an "Add activity" button in the title row (web) or navigation bar (iOS, Android) next to a "⋯" / "⋮" "More actions" menu holding "Disconnect". |

A "Powered by Strava" mark is visible wherever activity data shows.

## Connecting

- "Connect with Strava" sends the User to Strava's own authorization page; Harness never sees their Strava password.
- Harness requires read (private activities included) and write. Approving both returns the User to Activities, connected, and the list loads.
- Cancelling returns to Activities, not connected, with "Strava connection cancelled."
- Unchecking either permission saves nothing and shows "Harness needs permission to read and create your activities." with the connect button, so the User can retry.
- One Strava connection per User, private to them. The same Strava athlete may be connected by two Harness Users (no check); each holds their own access.
- The connection belongs to the User: it works from all their sessions and survives sign-out.

## On iOS and Android

Same behaviour as web (three states, 30 newest activities, Add activity, Disconnect), with these differences ([ADR-0038](../tech/adr/0038-strava-on-ios-and-android.md)).

**Tabs.** Activities is the first tab of the tab bar (Activities, Notifications, Settings), but the app still opens on Settings.

**Connecting.**
- "Connect with Strava" opens Strava's authorization in the Strava app when it is installed. Without it, iOS shows Strava's page in an in-app sheet; Android opens it in the system browser (not an in-app sheet). Harness never sees the Strava password. Either way the User comes back to Activities.
- Approving both permissions: Activities shows static row placeholders while the connection is saved, then "Connected to Strava" and the list.
- Closing the sheet, pressing Android back, or switching back from the Strava app without deciding shows nothing: Activities is unchanged and not connected.
- Cancelling on Strava shows "Strava connection cancelled."; unchecking a permission shows "Harness needs permission to read and create your activities." with the connect button.
- A return that does not match the request the app started, lacks a code or scope, or arrives after the app restarted saves nothing and shows "Strava connection cancelled." A return while signed out is ignored.
- "Connect with Strava" is disabled while a request runs.

**Activity list.** Dates use the device's locale and time zone; "WeightTraining" reads "Weight Training"; a sport outside the 8 shows Strava's name; tapping a row does nothing. The list reloads when the tab appears, when the app returns to the foreground on it, and after an activity is created. There is no pull-to-refresh.

**Add activity.** A "+" in the navigation bar (iOS) or top app bar (Android) pushes the screen, with Save below the form (disabled while it runs).
- Sport: native menu of the 8 sports ("Choose a sport").
- Start: native date and time pickers that cannot go past now, default now, sent with the device's UTC offset.
- Duration: typed as h:mm:ss on a numeric keyboard, hint "Hours:minutes:seconds, for example 0:45:00".
- Distance (km): comma or dot accepted.
- Errors show under a field once it is edited and left, and all show on Save.
- Going back closes the screen without a prompt and drops the input.
- A failed save keeps every field and shows a banner above the form.

**Errors.** "Strava is unavailable right now. Try again." when Strava is down; "Something went wrong, try again later" when the phone has no network; list failures show the banner with Retry. An ended connection returns to not connected with "Your Strava connection has ended. Connect again." (from Add activity, back to Activities). A 401 keeps the existing sign-out.

**Disconnect.** "Disconnect" in the "⋯" (iOS) / "⋮" (Android) "More actions" menu opens the "Disconnect Strava?" alert with Cancel and Disconnect. On failure a banner shows and the User stays connected.

**Accessibility.** Every control is labelled for VoiceOver and TalkBack, errors and state changes are announced, text scales with Dynamic Type and font size, targets are at least 44 pt / 48 dp, contrast is WCAG AA in light and dark.

## Activity list

- The 30 most recent activities, newest first, no pagination; private "Only You" activities included.
- Each row: name, sport, date (local time), distance in km, duration as h:mm:ss.
- Empty: "No activities yet". Loading: static placeholders shaped like rows ([ADR-0036](../tech/adr/0036-static-loading-placeholders-by-default.md)).
- Reloaded every time the tab opens and after an activity is created.

## Add activity

| Field | Rule |
|---|---|
| Name | Required |
| Sport | Required: Run, Ride, Swim, Walk, Hike, Workout, WeightTraining, Yoga |
| Start date and time | Required, defaults to now, local time, not in the future |
| Duration | Required, greater than zero |
| Distance (km) | Optional, zero or more |
| Description | Optional |

- Errors show on the field before submit and are announced.
- On success the activity is created on Strava as a manual activity and the User is back on the list with it on top.
- On failure the entered fields are kept.
- No GPS file upload: manual entry only.

## Errors

- Access revoked on Strava's side: the connection is forgotten on the next Strava call and the page returns to not connected with "Your Strava connection has ended. Connect again."
- Strava unreachable, slow or over quota: banner "Strava is unavailable right now. Try again." with a retry button (list) or the form kept (create).

## Disconnect

- "Disconnect" sits in the "More actions" menu (not a large button) and asks for confirmation; cancelling changes nothing.
- Harness forgets the connection and asks Strava to revoke access, best effort: the Harness side counts even if Strava does not answer. The User's activities stay on Strava.
- Deleting the Harness User does the same ([ADR-0025](../tech/adr/0025-user-deletion.md)).

## Accessibility and design

WCAG AA, fully keyboard operable, labelled fields with announced errors, 44 px targets (mobile: see "On iOS and Android"). Web, iOS and Android mockups (light and dark) for the Activities states, the Add activity form and the disconnect confirmation live in `docs/design/mockups` and are made before the UI is built (D15, D37); the mobile build follows the web merge (ADR-0037 D6). Strava brand rules: official "Connect with Strava" button and "Powered by Strava" mark.

## Limits

See [known-issues.md](../known-issues.md): the feature is inert until a Strava app is configured; a new Strava app accepts only its owner as athlete and has low quotas; no Strava on iOS and Android yet (being built under ADR-0038; the known issue is removed when the last implementation ticket ships). The official Strava marks on mobile wait on the owner dropping the files.

Success is shown by automated tests, then the owner on staging connecting Strava, seeing recent activities, creating one and finding it in Strava; no metrics.

## Out of scope and possible future features

Deferred on purpose and kept here as a trace of ideas that can be added later:

- Athlete summary, stats totals and an activity detail screen.
- GPS file upload (GPX, FIT, TCX).
- Editing or deleting activities.
- Webhooks or real-time sync (the list is re-read on open).
- Segments, routes, kudos and clubs.
- Other providers (Garmin, Polar...).
- Strava-related Harness notifications.
- Pagination beyond 30 activities.
- Pull-to-refresh, a discard prompt on Add activity, tapping a row for detail, and changing the app's landing tab (mobile).
