# ADRs

| Entry | Description |
|---|---|
| [0001](0001-harness-is-an-agentic-sandbox.md) | Harness is a sandbox to test the agentic workflow; features are experiments |
| [0002](0002-monorepo-around-a-shared-openapi-contract.md) | Monorepo evolving API and clients around a shared OpenAPI contract |
| [0003](0003-skeleton-layout-apps-and-packages.md) | Skeleton layout: apps/{api,web,ios,android}, packages/{contract,web-client} |
| [0004](0004-github-actions-ci-per-part.md) | GitHub Actions CI per part on every PR, path-filtered |
| [0005](0005-contract-is-code-first.md) | Contract is code-first: Hono + Zod generate the committed OpenAPI file, CI checks drift |
| [0006](0006-bun-workspaces-and-runtime.md) | bun workspaces; bun is also the API runtime and test runner |
| [0007](0007-path-scoped-platform-coding-rules.md) | Path-scoped coding rules per app (iOS, Android, web, API); SwiftRouting for iOS navigation; Swift skills vendored |
| [0008](0008-api-database-foundation-via-kysely.md) | API database foundation: Kysely, migrate command, database check in `/health`; PostgreSQL via `pg` |
| [0009](0009-front-request-layers.md) | Request layers: web request modules, hand-written iOS and Android layers (Endpoint, APIClient, HTTPSession seam) with a shared error taxonomy |
| [0010](0010-accounts-email-password-self-sign-up.md) | Users: email and password, self sign-up, generic log in error; email verification added by ADR-0022 |
| [0011](0011-account-sessions-no-expiry-per-device-revocation.md) | Superseded by 0013. User sessions never expire; log out revokes per device |
| [0012](0012-login-and-sign-up-throttling.md) | Throttling: 5 failed log ins per email per 15 min, 10 sign-ups per IP per hour; in-memory, connection IP, known limits |
| [0013](0013-account-sessions-sliding-30-day-expiry.md) | User sessions: sliding 30-day expiry, `session_expired` 401, no refresh token; per-device log out; launch behaviour |
| [0014](0014-auth-mechanism-and-contract.md) | Auth mechanism: cookie on web, Bearer on mobile, opaque hashed tokens, argon2id, schema (`users`, `user_sessions`), `/v1` routes, error codes |
| [0015](0015-mobile-token-storage-and-android-dependencies.md) | Mobile token storage (Keychain, Keystore + AES-GCM) and Android dependencies (viewmodel-compose, kotlinx-serialization, no navigation-compose) |
| [0016](0016-api-layering-by-bounded-context-and-versioned-routes.md) | API layering: `identity` context (routes, controllers, services, repositories), `/v1` routes, light domain model, shared kernel, test seams |
| [0017](0017-ios-app-layout.md) | iOS app layout after VoodooTest: App/Core/Design/Screens, screens take only a view model, per-endpoint Bearer token, storage actors |
| [0018](0018-android-app-layout.md) | Android app layout after the iOS guidelines: app/core/design/screens, screens take only a view model, flow-scoped view models, Mutex session storage, per-endpoint Bearer token |
| [0019](0019-cross-platform-design-system.md) | Cross-platform design system: tech dark + teal tokens per platform, named primary/secondary variants, `H_` monogram, WCAG AA, mockup sources in `docs/design/` |
| [0020](0020-auth-form-validation-timing-and-button-gating.md) | Auth forms: submit button disabled until valid, errors on focus change and cleared live, keyboard submit on invalid form shows all errors, same on web/iOS/Android |
| [0021](0021-email-sending-via-smtp-and-mailpit.md) | Superseded by 0026. Email sending: generic SMTP, Mailjet relay in production, Mailpit in dev, in-memory fake in tests, TLS required, fail-fast config, no retry |
| [0022](0022-signup-email-verification-by-code.md) | Sign-up email verification: 6-digit emailed code, unverified users hold no session, 15 min / 5 attempts, 60 s and 5-per-hour send limits, replace unverified on re-sign-up |
| [0023](0023-edit-email-and-password.md) | Edit email and password: current password required, new email verified by code, other sessions revoked on password change, security notice emailed |
| [0024](0024-password-reset-by-emailed-code.md) | Password reset: emailed 6-digit code (no link), no account disclosure, all sessions revoked and signed in, verifies unverified users, one active code, known limits; tech design pending |
| [0025](0025-user-deletion.md) | User deletion: self-service, immediate permanent hard delete, current password re-checked (403 / 5-in-15-min 429), notice email, `user_deleted` event; API shape deferred to the plan |
| [0026](0026-email-sending-via-mailjet-send-api-and-templates.md) | Email sending via the Mailjet Send API: six hosted templates, variables only, dev logs instead of sending (`NODE_ENV`), fail-fast config, sandbox check, Mailpit and SMTP retired |
| [0027](0027-staging-on-cloudflare-workers.md) | Staging on Cloudflare Workers: auto-deploy from main, one origin (`/api` + SPA), real Mailjet emails, per-isolate throttle accepted, mobile environment picker, ordered pipeline with migrate before deploy |
| [0028](0028-device-list-and-remote-log-out.md) | Device list and remote log out: a User sees their active User sessions as Devices (label from the User-Agent, no IP or location), logs out one or all other devices, no password, unknown or foreign id answers 204; technical shape decided in the plan |
| [0029](0029-user-profile.md) | User profile: optional unique lowercase username (3-20, reserved list), free full name (1-50) and profile photo (JPEG/PNG/WebP up to 5 MB, public unguessable URL, 10 uploads/hour), visible only to the User for now, one Save, no password or notice email, photo deleted with the User (best effort); live push of profile changes to other clients (D15 amended 2026-12-07) |
| [0030](0030-live-profile-updates-over-sse.md) | Live profile updates over SSE: `GET /v1/users/me/events`, current profile as first event, 25 s ping, 30-min max stream life, `ProfileHub` (in-memory on Bun, one Durable Object per user on Workers) behind a `ProfileEvents` port, streams closed on session end, mobile in-memory profile store, loading profile card; amends ADR-0029 D20 (Env gains a Durable Object binding) |
| [0031](0031-code-emails-carry-a-link-that-prefills-the-code.md) | Code emails carry a link: a button in the three code emails opens the code screen with the code prefilled (iOS, Android, web), same device only, web relays to the open tab, never verifies by itself, staging and dev; amends 0022 D6 and 0024 D3; URL shape, Worker-served association files, BroadcastChannel relay |
| [0032](0032-notifications-types-channels-and-settings.md) | Notifications: two types (new sign-in, device logged out), type x channel settings (email, push) on by default, security emails not switchable, Android-only FCM push to other Devices, unread count, 50 most recent kept until User deletion |
| [0033](0033-navigation-tab-bar-on-mobile-top-tabs-on-web.md) | Navigation: native tab bar (Notifications, Settings) on iOS and Android opening on Settings, top tabs on web landing on Notifications, profile photo as Settings icon |
| [0034](0034-notifications-backend-context-data-api-and-fcm-delivery.md) | Notifications backend: `notifications` context with a `Notifier` port, background email/push, migration 0007 (notifications, opt-outs only, push registrations on session), `/v1/users/me` notification routes, FCM HTTP v1 over `fetch` + WebCrypto with optional secrets, refresh on open/foreground/push, new `PushSender` seam, log rules, template ids after main push |
| [0035](0035-notifications-client-navigation-and-push-implementation.md) | Notification clients: web routes (`/notifications` landing, `/settings`, `/settings/notifications`), iOS `TabRouter` with a rendered avatar, Android `NavigationBar` with conditional google-services and FCM service |
