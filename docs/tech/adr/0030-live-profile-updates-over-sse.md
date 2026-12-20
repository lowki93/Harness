# 0030 - Live profile updates over SSE

**Status:** Accepted
**Date:** 2026-12-08

## Context

Until now nothing is pushed to a client: a profile change made on one device shows on the others only at their next Signed-in load ([ADR-0029](0029-user-profile.md) D15, amended). The product now wants a change to appear live on the User's other open web tabs, iOS and Android devices ([user-profile.md](../../product/user-profile.md), Live updates). The request first said WebSocket. Staging is treated as production; the API runs on Bun locally and on Cloudflare Workers on staging ([ADR-0027](0027-staging-on-cloudflare-workers.md)), so one process can no longer be assumed to hold every open connection. D ids are from the work item `decisions.md`.

## Decision

- **Transport (D15).** Server-Sent Events: one long-lived `GET` per client, server to client only. Supersedes the WebSocket wording of the request.
- **Fan-out (D16).** One in-memory `ProfileHub` class behind a `ProfileEvents` port. Bun (local): one hub in the process. Workers (staging): one Durable Object per user (`user_{id}`) holding the same `ProfileHub`.
- **Route (D17).** `GET /v1/events` (`text/event-stream`; was `/v1/users/me/events` until 2026-12-20, the stream carries profile and notifications signals) behind the session middleware (cookie on web, Bearer on mobile); 401 before the stream without a valid session. Documented in OpenAPI with the event schema as a component ([ADR-0005](0005-contract-is-code-first.md) code-first contract).
- **Messages (D18, D23).** Event `profile`, data exactly the `GET /v1/users/me` body `{email, username, fullName, avatarUrl}`. The current profile is the first event of every stream, so clients make no catch-up request on launch, foreground return or reconnect. A `: ping` comment is sent every 25 s (Cloudflare closes idle connections after about 100 s).
- **Notifications signal (amended 2026-12-18).** The same stream, hub, Durable Object and `ProfileEvents` port (name kept) carry a second event `notifications` with `data: {}`, meaning "your notifications changed; refetch". The hub encoder is generic (name, data); `publish(userId, event)` takes `{type:'profile', profile} | {type:'notifications'}`, and the Durable Object `/publish` schema is the same union. The hub sends `notifications` right after `profile` on every stream open (extends D23: current state first, no catch-up request). Clients add a listener on the same connection, no second stream. Logs `notifications_event_published` (`user_id`, `count`) and `notifications_event_publish_failed`. OpenAPI documents `NotificationsEvent` in the `text/event-stream` response (`oneOf`).
- **Publish (D19).** After a successful profile PUT, avatar set and avatar remove, services call the `ProfileEvents` port with the re-read profile, formatted like `GET /v1/users/me`. Only committed changes are pushed.
- **Close (D20).** The port closes the streams of given sessions on revoke, revokeOthers, logOut, the other sessions deleted on password change, account deletion and password reset (all of the User's streams). Every stream also closes after 30 minutes so the client reconnects and the session is re-checked (expiry, sliding renewal).
- **Logs (D21).** `profile_stream_opened`, `profile_stream_closed` (with reason), `profile_event_published`; `user_id` and `session_id` only.
- **Client store (D22).** One local source of truth. Mobile: the profile is held in memory in the existing session storage (iOS actor, Android Mutex + StateFlow), cleared by `clear()` with the session, exposed by `profileStates()`; launch GET, PUT, avatar and stream all write to it, screens observe it; not persisted across launches. Web: react-query `['profile']` cache kept while signed in, cleared on sign-out, the stream writes with `setQueryData`.
- **Signed-in placeholder (D24).** While the store is empty the profile card shows a static loading variant on all three clients (avatar circle and grey bars, email shown, no shimmer), announced as "Loading profile". The Profile screen keeps its spinner.
- **Mobile connection (D25, D26).** `RootViewModel` runs a task (Android: Job) while signed in and in foreground (iOS `scenePhase`, Android `MainActivity` onStart/onStop) and cancels it otherwise, which closes the stream. The loop reconnects with a delay doubling from 1 s to 30 s with jitter; a 401 clears the session as today. `HTTPSession` / `HttpSession` gain `lines(for:)` (no-timeout configuration, mockable seam); `APIClient.lines(endpoint)` reuses `makeRequest`; `UserNetworkService.profileEvents()` parses SSE lines, decodes the existing API model and maps `APIError` to `AuthError`; the repository writes into the store.
- **Web connection (D27).** `SessionProvider` opens an `EventSource` while signed in and closes it on sign-out; each message calls `setQueryData(['profile'])`; the query does not refetch on mount while it has a value; the Profile form leaves edited fields alone (product D9). Vite proxy unchanged.
- **Test seams (D28).** API: `ProfileHub` unit tests, services with a fake `ProfileEvents`, end-to-end `app.request` (open stream, get the current profile, PUT, get the event). Web: fake `EventSource` via `vi.stubGlobal`. iOS and Android: mocked `lines` seam and existing storage mocks. Durable Object: manual check in `wrangler dev`, then on staging.

## Rationale

The need is one-way, so SSE fits: it reuses the session middleware, `app.request` tests, the Vite proxy and `EventSource` auto-reconnect, and needs no OkHttp WebSocket on Android. A hub per user in a Durable Object is the standard Cloudflare fan-out and keeps the logic in one class that is testable locally. Sending the current profile first removes every catch-up request. Closing streams at revocation and after 30 minutes keeps the trust boundary without a timer per session.

## Alternatives Considered

- WebSocket: two-way capability nobody needs, a separate upgrade path through the session middleware and tests, OkHttp WebSocket on Android.
- Postgres LISTEN/NOTIFY: one dedicated Postgres connection per client, not acceptable when staging is treated as production.
- Persisting the profile on disk on mobile: extra personal data at rest and a profile that could outlive its session (D22).

## Consequences

- The Worker `Env` is no longer string-only: it gains a Durable Object binding ([ADR-0029](0029-user-profile.md) D20 amended).
- `wrangler.jsonc` gains `durable_objects` and a migration, in the root config and in `env.staging`.
- The Durable Object path is verified only in `wrangler dev` and on staging; local `bun` tests cover the shared `ProfileHub` only.
- Local dev is limited to 6 HTTP/1.1 connections per domain, so many open tabs can starve other requests.
- Each client gains a loading profile card; the mobile apps gain a foreground-only connection loop.
- Email change and remote log out are still not pushed.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created |
| 2026-12-18 | The stream also carries a payload-less `notifications` event (sent after `profile` on open); hub encoder generic, `publish` and the DO `/publish` schema take a union; `NotificationsEvent` added to OpenAPI; new logs (see Notifications signal) |
| 2026-12-13 | D24 generalised by [ADR-0036](0036-static-loading-placeholders-by-default.md): the Profile screen spinner migrates when the screen is next touched |
| 2026-12-20 | Route moved to `GET /v1/events`; same events (`profile`, `notifications`), 25 s ping, 30-min close and session-end close; old path answers 404, no aliases, see [0014](0014-auth-mechanism-and-contract.md) |
