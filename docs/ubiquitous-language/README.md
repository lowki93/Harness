# Glossary

| Term | Definition |
|---|---|
| Contract | The OpenAPI description of the API surface, in `packages/contract/`, shared by the API and its clients and served as Swagger UI docs. |
| Part | One independently built and checked unit of the monorepo: an app or a package; CI runs per part. |
| App | A runnable part under `apps/` (api, web, ios, android). |
| Package | A shared, non-runnable part under `packages/` (contract, web-client). |
| Generated client | Code produced from the contract (e.g. `packages/web-client`), never edited by hand. |
| Skeleton | The first work item's minimal set of parts, with no business feature. |
| Contract drift | The committed contract no longer matches what the API generates; CI fails until it is regenerated. |
| Migration | A versioned, ordered change to the database schema, applied by the API's `migrate` command; rerunning with none pending does nothing. |
| Request layer | The code in a front app that calls the API and returns a decoded value or a typed error (HTTP, decoding or transport); screens never call the network directly. |
| Database check | The part of `GET /health` that tests the database connection and reports `database: ok` or `unreachable`. |
| Endpoint | A description of one API call (path, method, query) in a mobile request layer, declared as one enum per resource and sent by the API client. |
| API model (DTO) | The `XAPIModel` type that mirrors a JSON response exactly, decoded by a network service and then mapped to a domain model. |
| Network service | A mobile class that sends an Endpoint through the API client, decodes the raw body into an API model and maps it to a domain model. |
| Repository | A mobile class that exposes domain models to view models by calling network services, hiding where the data comes from. |
| User | A person's identity in Harness, identified by a unique email and a password. The term Account is retired (D38): use User in code, API and docs. |
| Sign up | Creating an Unverified user with an email and a password typed twice; the person then verifies their email with a Verification code and is signed in. |
| Verified user | A User whose email ownership was proven with a Verification code; only a Verified user can hold a User session ([ADR-0022](../tech/adr/0022-signup-email-verification-by-code.md)). |
| Unverified user | A User who signed up but has not yet entered a correct Verification code; holds no User session and can reach nothing. |
| Verification code | The 6-digit code emailed to a User, valid 15 minutes, one active at a time, voided after 5 wrong attempts; it is typed into the check-your-email screen, or prefilled there by the Code link; it is never verified by following a link ([ADR-0031](../tech/adr/0031-code-emails-carry-a-link-that-prefills-the-code.md)). |
| Code link | The button in a code email that opens the code screen on the client holding the pending flow with the Verification code prefilled; it never verifies by itself and works on the same device only ([ADR-0031](../tech/adr/0031-code-emails-carry-a-link-that-prefills-the-code.md)). |
| Email change | A signed-in User replacing their email: a Verification code is sent to the new email and the old one stays the login until it is confirmed ([ADR-0023](../tech/adr/0023-edit-email-and-password.md)). |
| Password change | A signed-in User setting a new password after giving the current one; every other User session is revoked, this device stays signed in. |
| Password reset | A signed-out User who forgot their password setting a new one with a Verification code emailed to them (typed or prefilled by the Code link, never reset by a link alone); it signs them in, revokes every other User session and verifies an Unverified user ([ADR-0024](../tech/adr/0024-password-reset-by-emailed-code.md)). |
| User deletion | A signed-in User permanently removing their own User and everything attached, after re-entering their password; the UI says "Delete account" ([ADR-0025](../tech/adr/0025-user-deletion.md)). |
| Log in | Starting a User session with an email and password. |
| Log out | Ending this device's User session on the server and clearing local state, even if the server call fails. |
| Device | A User session as shown to the User on the Devices screen, labelled from the User-Agent of the device that opened it ("Unknown device" if none was recorded) ([ADR-0028](../tech/adr/0028-device-list-and-remote-log-out.md)). |
| Log out of all other devices | Ending every User session of the User except the current one, with no password; this device stays signed in ([ADR-0028](../tech/adr/0028-device-list-and-remote-log-out.md)). |
| Signed-in screen | The screen shown while a User session is active: a profile card (profile photo or initials, full name, @username, email) and the actions Edit profile, Sign-in & security and Log out. |
| User session | A user's sign-in on one device or browser; it expires after 30 days without use (each use extends it) and otherwise ends on Log out. Distinct from the mobile `HTTPSession` / `HttpSession` network seam. |
| Session token | The opaque random token that identifies a User session; the client sends it (cookie on web, Bearer header on mobile) and the API stores only its SHA-256 hash. |
| Design system | The per-platform set of design tokens and reusable components from which every screen is composed ([ADR-0019](../tech/adr/0019-cross-platform-design-system.md)). |
| Design token | A named value (colour in light and dark, type, spacing, radius) mirrored on each platform from `docs/design/README.md`; screens never hard-code one. |
| Variant | A named style of a control, `primary`, `secondary`, `danger`, `accent-link` or `danger-link` (e.g. the Log out button is secondary, Delete account is a danger button in Sign-in & security, a device's Log out on Devices is a danger link). |
| Monogram | The `H_` mark used as app icon, favicon, brand header and startup screen. |
| Reference mockup | The approved canvas of the four screens in light and dark; its sources under `docs/design/mockups/` are the editable visual source of truth. |
| Mailjet template | An email's subject and content, kept in the repository and pushed to Mailjet, filled by the API with variables. |
| Environment | Where the app runs and which API a client talks to: `dev` (local API, reached by mobile through ngrok) or `staging` (shared deployment). Mobile debug builds switch between them; release builds use staging ([ADR-0027](../tech/adr/0027-staging-on-cloudflare-workers.md)). |
| Staging | The shared, auto-deployed environment at `https://harness-staging.kevinbudain.fr` (Cloudflare Worker, Neon database, real Mailjet emails), rebuilt from every push to `main` ([ADR-0027](../tech/adr/0027-staging-on-cloudflare-workers.md)). |
| Username | A User's optional, unique public handle, saved lowercase, 3 to 20 characters from a-z, 0-9, `-` and `_`; the future search key of the friend system, never the email ([ADR-0029](../tech/adr/0029-user-profile.md)). |
| Full name | A User's optional free-text name (1 to 50 characters, trimmed, not unique) shown on the profile card ([ADR-0029](../tech/adr/0029-user-profile.md)). |
| Profile photo (avatar) | A User's optional picture (JPEG, PNG or WebP up to 5 MB) shown cropped to a circle; without one, initials from the full name, else the username, else the email are shown ([ADR-0029](../tech/adr/0029-user-profile.md)). |
| Profile screen | The screen opened by "Edit profile" where a User edits username and full name with one Save and changes or removes the profile photo. |
| Reserved username | A username that cannot be chosen (admin, support, harness...), refused with the same "That username's taken" message as a taken one ([ADR-0029](../tech/adr/0029-user-profile.md)). |
| Live update | A change pushed to the User's other open clients (web tabs, iOS, Android) without a refresh: a profile change, or the Notifications unread count; falls back to reload-on-show or the existing refresh triggers when disconnected ([ADR-0029](../tech/adr/0029-user-profile.md), [ADR-0030](../tech/adr/0030-live-profile-updates-over-sse.md)). |
| Profile stream | The long-lived `GET /v1/users/me/events` connection (Server-Sent Events) that carries a User's current profile on open and each later change, plus a payload-less `notifications` signal (sent on open and whenever the User's notifications change) telling clients to refetch, closed when its session ends ([ADR-0030](../tech/adr/0030-live-profile-updates-over-sse.md)). |
| Notification | A record of account activity shown on the Notifications page of every app, also emailed and, on Android, pushed according to the User's Notification settings; not a security notice ([ADR-0032](../tech/adr/0032-notifications-types-channels-and-settings.md)). |
| Notification type | The kind of event a Notification reports; v1 has new sign-in and device logged out. |
| Notification settings | A User's switches, one per Notification type per channel (email, push), all on by default and the same on every app; the in-app list is never switched off. |
| Unread count | The number of a User's Notifications not yet read, shown as the badge on the Notifications tab (hidden at 0, "99+" above 99) and kept current live on every open Device and browser tab; showing the Notifications page sets it to 0. |
| Push registration | An Android Device's FCM token tied to its User session; removed when that session ends, so a logged-out Device receives no push. |
| Strava connection | A User's private link to their Strava athlete, made once on Strava's consent page with read and write permissions, shared by all their sessions, removed by Disconnect or User deletion ([ADR-0037](../tech/adr/0037-strava-integration.md)). "Account" stays retired: code and API say Strava connection. |
| Activity | A sport session of the User on Strava, shown on the Activities tab (name, sport, date, distance, duration) or created there by manual entry; it stays on Strava when the connection ends. |
| Athlete | Strava's term for the person who owns a Strava profile; the Harness User connects their own Athlete, and Harness does not model it beyond the connection. |
| Passkey | A WebAuthn credential a User registers on the web as a second factor, named, listed with date added and last use; a User holds up to 10 ([ADR-0039](../tech/adr/0039-passkey-as-an-opt-in-second-factor.md)). |
| Two-factor authentication (2FA) | An opt-in state, on while a User holds at least one passkey, where log in needs the password and a second factor; turned off by removing the last passkey ([ADR-0039](../tech/adr/0039-passkey-as-an-opt-in-second-factor.md)). |
| Second-factor step | The log in stage after a correct password for a User with 2FA: no session exists yet, and the User gives a passkey or an emailed code within 5 minutes ([ADR-0039](../tech/adr/0039-passkey-as-an-opt-in-second-factor.md)). |
| Email backup code | The 6-digit code emailed at the second-factor step in place of the passkey; it completes only that log in, leaves 2FA and passkeys unchanged, and triggers a notice email ([ADR-0039](../tech/adr/0039-passkey-as-an-opt-in-second-factor.md)). |
| Handoff code | A one-time code the web page returns to the mobile app through `harness://second-factor` after a passkey; the app exchanges it with its own second-factor token for a session, and it is useless alone ([ADR-0040](../tech/adr/0040-passkey-second-factor-implementation.md)). |
