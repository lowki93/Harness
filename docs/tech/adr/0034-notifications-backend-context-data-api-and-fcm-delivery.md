# 0034 - Notifications backend: context, data model, API contract and FCM delivery

**Status:** Accepted
**Date:** 2026-12-13

## Context

[ADR-0032](0032-notifications-types-channels-and-settings.md) fixes what notifications are. This ADR fixes how the API stores, exposes and delivers them, within [ADR-0016](0016-api-layering-by-bounded-context-and-versioned-routes.md) layering, the Mailjet mail path ([ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md)) and the Workers free plan ([ADR-0027](0027-staging-on-cloudflare-workers.md)).

## Decision

**Bounded context (D32).** New `src/notifications/` (routes, controllers, services, repositories, database). Identity services call an injected `Notifier` port, like the mailer. The notification row is written inside the request; email and push go out in the background (`waitUntil` on Workers). A notify failure never fails the calling action.

**Data model (D33).** Migration 0007:

| Table | Columns |
|---|---|
| `notifications` | id, user_id (FK, cascade), type, device_label, actor_device_label, created_at, read_at (null = unread) |
| `notification_opt_outs` | user_id, type, channel; only switched-off cells, no row = on |
| `push_registrations` | session_id (PK, FK `user_sessions` cascade), user_id, token (unique) |

**API (D34).** Under `/v1/notifications` (moved off `/v1/users/me` on 2026-12-20), session auth; paths below are relative to `/v1`:

| Route | Behaviour |
|---|---|
| `GET /notifications` | `{items (max 50, newest first), unreadCount}`, no side effect |
| `POST /notifications/read` | marks all read, 204 |
| `GET` / `PUT /notifications/settings` | full matrix `{newSignIn:{email,push}, deviceLoggedOut:{email,push}}` |
| `PUT` / `DELETE /notifications/push-registration` | `{token}` for the current session |

**FCM delivery (D35).** FCM HTTP v1 called directly with `fetch`: RS256 service-account JWT signed with WebCrypto, access token cached per isolate. Secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`; any missing = push disabled, no error. An UNREGISTERED or invalid-token answer deletes the registration. Tokens are never logged.

**Unread freshness (D36).** Unread count is live (amended 2026-12-18): the API publishes a payload-less `notifications` signal on the profile stream ([ADR-0030](0030-live-profile-updates-over-sse.md)) once per Notifier call after `record()`, and once after `markAllRead` (actor included), in the background, never failing the action. Clients run their existing refresh on the signal (web query invalidate, iOS `refresh()`, Android `refreshUnreadCount()`), or the show flow when the Notifications tab is shown, so a notification arriving there is listed as new and marked read. The existing fetch triggers (open, app foreground / web tab visible, Android push receipt) stay as fallback. Rejected: carrying `unreadCount` in the event (a `countUnread` per publish, new client write paths, and the tab still needs a refetch).

**Mail templates (D31).** The two notification email templates are pushed by the mail-templates workflow on `main`; their real ids land in `mailjet-template-ids.ts` in a follow-up change. Until then notification emails fail in Mailjet mode, are logged, and never fail the action.

**Test seams (D40).** Existing seams plus one new port, `PushSender`: route tests via `app.request` with in-memory repos, `RecordingMailer` and a recording `PushSender` fake; the FCM sender is unit-tested with a fake `fetch` like Mailjet; Kysely repos run the contract suites.

**Logging and design (D41).** Logs: `notification_created` (user_id, type), `push_sent` / `push_failed` (count, status), `push_registration_removed`; never tokens, emails or device labels. New design components (tabs, switch, badge, notification row) and light/dark mockups go to `docs/design` with contrast checked.

## Rationale

Ports match the existing pattern; no event bus or queue is needed at two types. Storing only opt-outs gives default-on without backfill. Session cascade drops push tokens on any log out. No SDK fits Workers, so `fetch` + WebCrypto. A payload-less signal reuses each client's refresh and stale-answer guards and keeps the event schema trivial. No other users' ids appear in paths; GET stays side-effect free.

## Consequences

- One new port (`PushSender`) and one migration.
- Notification emails do not send in Mailjet mode until the template ids follow ([known-issues.md](../../known-issues.md)).
- The access token cache is per isolate, so cold isolates re-sign a JWT.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Created |
| 2026-12-18 | D36 amended: unread freshness is live via the `notifications` signal on the profile stream; fetch triggers kept as fallback; `unreadCount` in the event rejected |
| 2026-12-20 | D34 routes moved to `/v1/notifications`, `/v1/notifications/read`, `/v1/notifications/settings`, `/v1/notifications/push-registration` (rejected `/v1/notification-settings`, `/v1/push-registration`); the signal rides `GET /v1/events`; old paths answer 404, no aliases, see [0014](0014-auth-mechanism-and-contract.md) |
| 2026-12-20 | The notifications context receives `requireSession` as a parameter and mounts `/v1/notifications/*` itself, like `strava.register(app, requireSession)`; the ordering dependency on identity registration in `app.ts` goes away (D10) |
