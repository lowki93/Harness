# 0037 - Strava integration

**Status:** Accepted
**Date:** 2026-12-17

## Context

A User who trains with Strava has to leave Harness to see what they did or to log a session recorded without a device. This ADR records the product and functional decisions of the Strava integration. Behaviour is described in [strava.md](../../product/strava.md).

## Decision

| # | Decision |
|---|---|
| D1 | API and web ship first; iOS and Android follow in a later work item. |
| D2 | Only the recent activities list is shown (name, sport, date, distance, duration); no athlete summary, stats totals or activity detail. |
| D3 | Adding an activity is manual entry only (name, sport, start, duration, distance, description), created on Strava; no GPS file upload. |
| D4 | Out of scope: editing or deleting activities, webhooks and real-time sync, segments, routes, kudos, clubs, athlete summary, stats, activity detail, GPS file upload, other providers, Strava-related notifications. Each is listed in the product doc as a possible future feature. |
| D5 | One Strava connection per User, private, disconnectable, deleted with the User ([ADR-0025](0025-user-deletion.md)). |
| D6 | Mobile has no Strava for now; revisit as a new work item once API and web are merged and checked on staging. |
| D8 | Known limit: only the Strava app owner can connect until Strava raises the app's athlete capacity; API quotas are low. |
| D9 | The feature ships inert: without a Strava client ID and secret the page says "Strava is not available.", with no error (same pattern as optional FCM, [ADR-0034](0034-notifications-backend-context-data-api-and-fcm-delivery.md)). |
| D10 | A new top tab "Activities" at `/activities` on web, next to Notifications and Settings ([ADR-0033](0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md)). |
| D11 | Read (private activities included) and write permissions are both required; missing either saves no connection and shows a message. |
| D13 | Add activity form: name and sport required; start defaults to now and is not in the future; duration above zero; distance optional and not negative; description optional; fields kept on error. |
| D15 | Web mockups (light and dark) for the Activities states, the Add activity form and the disconnect confirmation come before the UI is built. |
| D17 | Access revoked on Strava forgets the connection and shows "Your Strava connection has ended. Connect again."; Strava unreachable, slow or over quota shows a banner with retry and keeps form fields. |
| D18 | Disconnect asks for confirmation, forgets the connection and asks Strava to revoke access, best effort; activities stay on Strava. Deleting the User does the same. |
| D22 | Strava brand rules: the official "Connect with Strava" button and a "Powered by Strava" mark on displayed data. |

**Technical design: to be decided in the plan** (OAuth callback, token storage, data model, API routes).

## Rationale

A small first slice on the platform where the OAuth return is easiest, with only the data that gives value (what was done, and logging what was not recorded). A per-User connection keeps privacy simple and follows hard deletion. Shipping inert without configuration keeps environments working without a Strava app.

## Consequences

- Strava is available on web only until a mobile work item follows.
- Until the owner registers a Strava app per environment, the tab says Strava is not available.
- Only the app owner can connect at first.
- Technical decisions are added to this ADR (or a new one) once the plan settles them.

## History

| Date | Change |
|---|---|
| 2026-12-17 | Created |
