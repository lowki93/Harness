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
| D6 | Mobile has no Strava for now; revisit as a new work item once API and web are merged and checked on staging. Revisited: see [ADR-0038](0038-strava-on-ios-and-android.md). |
| D8 | Known limit: only the Strava app owner can connect until Strava raises the app's athlete capacity; API quotas are low. |
| D9 | The feature ships inert: without a Strava client ID and secret the page says "Strava is not available.", with no error (same pattern as optional FCM, [ADR-0034](0034-notifications-backend-context-data-api-and-fcm-delivery.md)). |
| D10 (superseded by D36) | A new top tab "Activities" at `/activities` on web, next to Notifications and Settings ([ADR-0033](0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md)). |
| D36 | Activities is the first tab on web, iOS and Android; the landing is unchanged (Notifications on web, Settings on mobile). Supersedes D10. |
| D37 | iOS and Android Activities mockups are drawn now, like web; the mobile build stays after the web merge (D6). |
| D38 | "Add activity" and "Disconnect" are not a row of two large buttons: web puts a compact "Add activity" button and a "⋯" "More actions" menu button (holding "Disconnect", in `danger`) in the page title row; iOS and Android put "+" and "⋯" / "⋮" in the navigation bar / top app bar. The confirmation dialog is unchanged. |
| D11 | Read (private activities included) and write permissions are both required; missing either saves no connection and shows a message. |
| D13 | Add activity form: name and sport required; start defaults to now and is not in the future; duration above zero; distance optional and not negative; description optional; fields kept on error. |
| D15 | Web, iOS and Android mockups (light and dark; D37) for the Activities states, the Add activity form and the disconnect confirmation come before the UI is built; the mobile build follows the web merge (D6). |
| D17 | Access revoked on Strava forgets the connection and shows "Your Strava connection has ended. Connect again."; Strava unreachable, slow or over quota shows a banner with retry and keeps form fields. |
| D18 | Disconnect asks for confirmation, forgets the connection and asks Strava to revoke access, best effort; activities stay on Strava. Deleting the User does the same. |
| D22 | Strava brand rules: the official "Connect with Strava" button and a "Powered by Strava" mark on displayed data. |

### Technical decisions

| # | Decision |
|---|---|
| D23 | Strava tokens are encrypted at rest with AES-GCM via `crypto.subtle`, key in the secret `STRAVA_TOKEN_KEY` (all-or-none with `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`). First third-party credentials stored server-side; Strava API policy 8.1; a DB leak must not grant Strava access. |
| D25 | No activity is stored or cached: the list is read live from Strava and a created activity is inserted on top client-side. Only tokens are stored, one row per User, cascade delete. Test seams: a `StravaClient` port (exchange code, refresh, list, create, revoke) faked in API route tests; its fetch adapter tested with a fake fetch like the FCM sender; web page tests with stubbed fetch. |
| D26 | Strava's OAuth redirect lands on the client: web `redirect_uri` = `APP_BASE_URL` + `/activities`. The page checks `state` (random, kept in `sessionStorage` before leaving), then POSTs `code` + `scope` to the API with the session cookie. Mobile later reuses the same POST from an in-app browser session with a `harness://` redirect (mobile mechanics: [ADR-0038](0038-strava-on-ios-and-android.md) D24-D28). One Strava app (staging domain; localhost is always allowed). A `SameSite=Strict` cookie is not sent on a cross-site redirect to the API; one endpoint serves all clients; no server-side flow state. |
| D27 | Before each call, refresh if the access token expires in under 5 minutes and store the new pair (the refresh token rotates). Refresh rejected: re-read the row once (a concurrent request may have refreshed); still rejected, or Strava answers 401: delete the connection and respond `strava_connection_ended`. A 401 against an access token that a concurrent refresh already replaced answers 503 `strava_unavailable`, not `strava_connection_ended`, and the connection is kept. |
| D28 | Validation on create activity: `name` 1-255 after trim; `sportType` one of the 8 (D13); `startDate` ISO 8601 with offset, not in the future, local time for Strava derived from it; `elapsedTime` integer seconds above 0; `distance` meters at least 0 (web enters km); `description` up to 2000. Connect requires granted scopes `activity:read_all` and `activity:write`. |
| D29 | User deletion: a small port injected into identity (like `Notifier`) reads the connection before `deleteById`, then revokes on Strava in background, best-effort, logged on failure; the row cascades. Logs `strava_connected`, `strava_disconnected`, `strava_connection_ended`, `strava_call_failed` (call, reason, status), `strava_call_refused` (call, result) and `strava_revoke_failed` (result), the three at error level, with `user_id` only, never tokens or activity names. Identity adds `user_deletion_prepare_failed` and `user_deletion_cleanup_failed`, at error level with `user_id` only: a hook that fails never blocks the deletion. Known limit: a refresh that rotates the token between `prepare` and `deleteById` leaves the new grant live on Strava (the cleanup revokes the stale one and logs `strava_revoke_failed`); the window is one database round trip and is accepted, since D29 reads before the delete. Config `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_TOKEN_KEY` all-or-none like FCM, optional CI upload like FCM, documented in the README and in the [ADR-0027](0027-staging-on-cloudflare-workers.md) history. Follows the Notifier and FCM precedents ([ADR-0034](0034-notifications-backend-context-data-api-and-fcm-delivery.md)); Strava policy 2.5 and 7.4. |
| D30 | API contract under `/v1/strava`, session required via `app.use('/v1/strava/*', requireSession)`: `GET /v1/strava` returns `{status: unavailable\|disconnected\|connected, authorizeUrl?}` (no state); `POST /v1/strava/connection {code, scope}`; `DELETE /v1/strava/connection` (204); `GET /v1/strava/activities` (`{ activities }`, 30 latest); `POST /v1/strava/activities` (201). New error codes: `strava_not_connected`, `strava_connection_ended`, `strava_scope_missing`, `strava_unavailable` (503: not configured, unreachable, over 10 s, or quota). New bounded context `apps/api/src/strava`. Identity comes from the session, so no `users/me` segment; this became the convention on 2026-12-20 ([ADR-0014](0014-auth-mechanism-and-contract.md)). Any other Strava 4xx on list or create (Strava refused the call) answers 503 `strava_unavailable`, logged `strava_call_refused`. |

Minor note (D24): the owner downloads the official "Connect with Strava" and "Powered by Strava" SVGs and drops them, unmodified, in `apps/web/public/strava/`; the code references those paths. The agent does not download files.

## Rationale

A small first slice on the platform where the OAuth return is easiest, with only the data that gives value (what was done, and logging what was not recorded). A per-User connection keeps privacy simple and follows hard deletion. Shipping inert without configuration keeps environments working without a Strava app.

## Consequences

- Strava is available on web only until a mobile work item follows.
- Until the owner registers a Strava app per environment, the tab says Strava is not available.
- Only the app owner can connect at first.
- Strava routes live under `/v1/strava/*` rather than `/v1/users/me/*` (D30); since 2026-12-20 this is the rule, not an exception.

## History

| Date | Change |
|---|---|
| 2026-12-17 | Created |
| 2026-12-17 | Technical decisions D23-D30 recorded as Accepted |
| 2026-12-17 | D36 (Activities first on every platform, supersedes D10) and D37 (iOS and Android mockups now, build after web) recorded |
| 2026-12-17 | D38 (Add activity and a Disconnect menu in the title row or navigation bar, no two large buttons) recorded |
| 2026-12-17 | D27 and D30 completed with two T4 answers: a 401 for an already-replaced access token and any other Strava 4xx on list or create both answer 503 `strava_unavailable`; list response wrapped as `{ activities }` |
| 2026-12-17 | D29 completed with T5: the two identity deletion log events, the non-blocking hook rule, and the accepted refresh-between-prepare-and-delete limit |
| 2026-12-17 | D6 revisited: mobile product and functional decisions recorded in [ADR-0038](0038-strava-on-ios-and-android.md) |
| 2026-12-17 | D26 forward pointer: mobile OAuth mechanics recorded in [ADR-0038](0038-strava-on-ios-and-android.md) |
| 2026-12-20 | D30 is no longer the first deviation: sessions, passkeys, notifications and events follow the same top-level pattern, see [0014](0014-auth-mechanism-and-contract.md) |
