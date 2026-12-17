# 0038 - Strava on iOS and Android

**Status:** Accepted
**Date:** 2026-12-17

## Context

[ADR-0037](0037-strava-integration.md) shipped Strava on API and web and deferred mobile (D6, D26). This ADR records the product and functional decisions of the mobile work item. Behaviour for the User is described in [strava.md](../../product/strava.md). The technical decisions of the mobile OAuth hand-off (D24-D32) follow the product and functional ones.

## Decision

| # | Decision |
|---|---|
| D1 | The owner drops the official Strava marks ("Connect with Strava", "Powered by Strava") once; the agent converts them for the iOS asset catalog and Android vector drawables. Mobile UI showing the marks waits on that drop; other work proceeds ([ADR-0037](0037-strava-integration.md) D22, D24). |
| D2 | Scope: full web parity on iOS and Android (Activities tab, the three states, connect and disconnect, the 30 newest activities, Add activity). Same out-of-scope list as web (ADR-0037 D4). |
| D3 | The apps still open on Settings; Activities is first in tab order only ([ADR-0033](0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md), ADR-0037 D36). |
| D5 | Known limits kept: Strava app accepts only its owner, low quotas, feature inert until configured (ADR-0037 D8, D9). |
| D7 | The User approves Harness in the Strava app when it is installed, otherwise on Strava's authorization page in an in-app browser sheet (iOS system auth sheet, Android Custom Tab). Both return to Harness on the Activities tab. On Android, the Custom Tab part is superseded by D26; iOS keeps D7. |
| D8 | Leaving the approval without approving or cancelling on Strava (closing the sheet, Android back, switching back from the Strava app) shows nothing: back on Activities, still not connected. "Strava connection cancelled." shows only when Strava itself reports a cancel. |
| D9 | After approval: Activities with the static row placeholders ([ADR-0036](0036-static-loading-placeholders-by-default.md)) while the connection is saved, then "Connected to Strava" and the list. |
| D10 | A return that does not match the request the app started (state mismatch, missing code or scope, another User now signed in) saves nothing and shows "Strava connection cancelled.". |
| D12 | Accessibility: every control has a VoiceOver / TalkBack label, field errors are announced, Dynamic Type / font scale respected, 44 pt / 48 dp targets, WCAG AA contrast in light and dark. |
| D13 | Add activity inputs: Sport is a native menu of the 8 sports; Start uses native date and time pickers, capped at now, local time; Duration is one text field typed as h:mm:ss with a numeric keyboard (hint "Hours:minutes:seconds, for example 0:45:00"). |
| D14 | The list reloads when the Activities tab appears, when the app returns to the foreground on it, and after an activity is created; no pull-to-refresh. |
| D15 | Add activity is a pushed screen with Save below the form; field errors inline on blur once edited, every error on Save ([ADR-0020](0020-auth-form-validation-timing-and-button-gating.md)); leaving with back drops entered data without asking. |
| D16 | Errors: create failure keeps the fields with a banner above the form; 503 shows "Strava is unavailable right now. Try again."; no network shows "Something went wrong, try again later"; list failure shows the banner with Retry; an ended connection returns to not connected with "Your Strava connection has ended. Connect again."; 401 keeps the existing sign-out. |
| D17 | "Disconnect" in the menu opens the "Disconnect Strava?" alert (mockup copy); Cancel changes nothing; success shows the not-connected card; failure shows the banner and stays connected. |
| D19 | A Strava return after an app restart saves nothing and shows "Strava connection cancelled." (the pending request lives in memory only); while signed out the return is ignored. |
| D20 | "Connect with Strava" and "Save" are disabled while their request runs; one tap creates at most one connection or activity. |
| D24 | The API builds the mobile authorization URL: `GET /v1/strava?client=mobile` returns `authorizeUrl` on `https://www.strava.com/oauth/mobile/authorize` with `redirect_uri` = `harness://{APP_BASE_URL hostname}/strava`; without the param nothing changes for web. Apps only add `state`. Token exchange (`POST /v1/strava/connection`) is unchanged: Strava's exchange takes no `redirect_uri`. |
| D25 | The `harness://` custom-scheme interception risk is accepted as a known limit ([known-issues](../../known-issues.md)): another app claiming `harness://` could catch the Strava code on Android or on the iOS Strava-app path (Strava has no PKCE); `state` still blocks forged returns. Revisit when App Links / universal links are verified. |
| D26 | Android opens Strava's authorization with one implicit `ACTION_VIEW` intent on Strava's https mobile authorize URL (Strava's documented pattern): the Strava app handles it when installed, else the system browser. No Custom Tab, no new dependency. iOS keeps D7. **Supersedes D7 for Android only.** |
| D27 | iOS: `canOpenURL(strava://oauth/mobile/authorize)` opens the Strava app, the return is caught by `.onOpenURL` as a new Link case; otherwise `ASWebAuthenticationSession` with callback scheme `harness`. `strava` in `LSApplicationQueriesSchemes`, `harness` URL type registered. |
| D28 | The pending authorization (state + signed-in User, single use, checked on return per D10, D19) is kept in memory in one app-scoped object per platform. |
| D29 | Test seams: API route tests for `?client=mobile`; iOS and Android view-model tests with the existing repository mocks plus a small injected launcher that opens the authorization; Link parser tests; no UI tests. |
| D30 | The owner drops the official SVGs in `apps/web/public/strava/` (fixes web); iOS imports them as vector assets; Android gets hand-converted vector drawables. |

### Minor decisions (defaults)

| # | Decision |
|---|---|
| D4 | Success signal: automated tests, then the owner on staging connects Strava from each app, sees activities, creates one and finds it on Strava; no metrics. |
| D6 | When mobile ships: the known issue "No Strava on iOS and Android" is removed, the product doc says web, iOS and Android, and the ADR-0033 note on Activities is updated. |
| D11 | Tapping an activity row does nothing (no activity detail, ADR-0037 D4). |
| D18 | Copy gaps between the iOS and Android mockups are filled with the web copy: empty "No activities yet" plus hint; not-connected card title, text and button; rows name / "Sport · local date" / "km · h:mm:ss"; "Weight Training" label; unknown sports shown as Strava names them. |
| D21 | The distance field accepts the device's decimal separator and a dot (8,42 or 8.42 km). |
| D22 | Dates and times are shown in the device's locale and time zone; start is sent as ISO 8601 with the device's UTC offset. |
| D23 | A sport outside the 8 offered is listed normally with the raw Strava name. |
| D31 | Strava API codes (`strava_not_connected`, `strava_connection_ended`, `strava_scope_missing`, `strava_unavailable`) are added to each app's existing API error mapping ([ADR-0009](0009-front-request-layers.md)); no new analytics or logging. |
| D32 | A Strava return is `harness://` with path `/strava` and any host (the host only has to satisfy Strava's callback domain, and the environment picker of [ADR-0027](0027-staging-on-cloudflare-workers.md) switches API host at runtime); the Android intent filter and the iOS Link parser match the same. |

## Rationale

The web slice settled the behaviour and the API contract, so mobile copies it rather than redesigning it, and only departs where the platform differs: the Strava app handoff, native pickers, tab landing and in-memory OAuth state. Treating an unmatched or stale return as a cancel keeps the trust boundary the same as on web without persisting OAuth state. Silent dismissal avoids return-detection heuristics.

## Consequences

- Strava is available on web, iOS and Android once the mobile work item merges.
- Mobile UI showing the Strava marks waits on the owner dropping the official files (D1).
- A User who restarts the app mid-approval sees "Strava connection cancelled." and must connect again (D19).
- The mobile OAuth return (ADR-0037 D26) uses a `harness://` custom scheme, with an accepted interception limit (D25, known-issues); Android uses the system browser, not an in-app sheet (D26).
- The API contract gains an optional `client=mobile` parameter on `GET /v1/strava` (D24); web is unchanged.

## History

| Date | Change |
|---|---|
| 2026-12-17 | Created. Decisions D1-D23 of the mobile Strava work item; D1, D2, D3, D5, D7-D10, D12-D17, D19, D20 confirmed at the escalation gate, the rest recorded as defaults |
| 2026-12-17 | Technical decisions D24-D30 recorded as Accepted, D31 and D32 as minor defaults; D26 supersedes D7 for Android only (D7 text kept, pointer added) |
