# Strava

Web only for now (API + web); iOS and Android follow in a later work item. Decisions: [ADR-0037](../tech/adr/0037-strava-integration.md). Navigation context: [ADR-0033](../tech/adr/0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md).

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

WCAG AA, fully keyboard operable, labelled fields with announced errors, 44 px targets. Web, iOS and Android mockups (light and dark) for the Activities states, the Add activity form and the disconnect confirmation live in `docs/design/mockups` and are made before the UI is built (D15, D37); the mobile build follows the web merge (D6). Strava brand rules: official "Connect with Strava" button and "Powered by Strava" mark.

## Limits

See [known-issues.md](../known-issues.md): the feature is inert until a Strava app is configured; a new Strava app accepts only its owner as athlete and has low quotas; no Strava on iOS and Android yet.

Success is shown by automated tests, then the owner on staging connecting Strava, seeing recent activities, creating one and finding it in Strava; no metrics.

## Out of scope and possible future features

Deferred on purpose and kept here as a trace of ideas that can be added later:

- iOS and Android (next work item once web is merged and checked on staging).
- Athlete summary, stats totals and an activity detail screen.
- GPS file upload (GPX, FIT, TCX).
- Editing or deleting activities.
- Webhooks or real-time sync (the list is re-read on open).
- Segments, routes, kudos and clubs.
- Other providers (Garmin, Polar...).
- Strava-related Harness notifications.
- Pagination beyond 30 activities.
