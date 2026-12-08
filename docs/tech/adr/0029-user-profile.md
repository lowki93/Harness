# 0029 - User profile: username, full name and profile photo

**Status:** Accepted
**Date:** 2026-12-06

## Context

A signed-in User is known only by their email: the Signed-in screen says "Signed in as {email}". [ADR-0010](0010-accounts-email-password-self-sign-up.md) and [ADR-0023](0023-edit-email-and-password.md) left profile management out of scope. A friend system is planned, and it needs a public, shareable handle that is not the email: searching by email discloses whether an address has a User and exposes personal data.

## Decision

- **Visibility (D1).** Only the User sees their own profile for now. It personalises the Signed-in screen and a Profile screen and prepares social features.
- **Clients (D2).** API, web, iOS and Android ship together, with mockups and docs ([ADR-0025](0025-user-deletion.md) D3 precedent).
- **Optional, not at sign-up (D3).** Username, full name and photo are all optional. Sign-up stays email + password; a new User starts with none of them; existing Users need no action.
- **Scope limits (D4).** Staging and local dev only (no production). The platform picker only, no in-app crop or edit tools. No third-party avatars (Gravatar). Success signal: on staging a User sets a profile on one client and sees it on the others.
- **Photo files (D5).** JPEG, PNG or WebP, at most 5 MB, shown cropped to a circle. iOS and Android convert a HEIC photo to JPEG before upload. Out of limits: a clear message and the profile stays unchanged.
- **Username and full name (D7, D8, D9).**
  - Username: unique, optional, lowercased on save, 3 to 20 characters from `a-z`, `0-9`, `-`, `_`, changeable or clearable at any time. It is the future search key of the friend system: by username, never by email.
  - Taken: "That username's taken". Saving one's own current username in another case is not an error.
  - Full name: free text (accents, spaces, any script), trimmed, 1 to 50 characters, not unique, optional; emptying the field clears it.
  - Initials for the avatar fallback come from the full name, else the username, else the email.
- **Reserved usernames (D11).** admin, administrator, root, system, support, help, security, staff, moderator, official, harness, api, www, me, null, undefined (any case) are refused with the same "That username's taken" message, so the list is not revealed.
- **Edit flow (D6, D12).** An "Edit profile" button on the Signed-in screen opens the Profile screen. Username and full name are one form with one Save button: per-field errors, Save enabled only when something changed, validation timing as [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md); if one field is invalid neither is saved. The photo is separate and uploads right after it is picked. No password and no notice email: a profile change is not sensitive (the [ADR-0023](0023-edit-email-and-password.md) pattern does not apply).
- **Signed-in screen (D10).** A header card with the avatar, full name, @username and email, then "Edit profile" as the first button above Change email, Change password, Devices, Log out and Delete account. Missing parts are left out; the email is always shown; no photo shows initials.
- **Replace and remove (D13, D16).** A new photo replaces the old one, which is deleted; the avatar changes only once the upload is confirmed, a loading indicator shows meanwhile, and on failure the old photo stays with a retry. "Remove photo" asks "Remove photo?" first, then deletes the file and shows initials.
- **User deletion (D14).** The photo is deleted with the User ([ADR-0025](0025-user-deletion.md)). If the storage delete fails the deletion still succeeds with the same response, and the failure is logged with ids only so the orphan stays traceable.
- **Visibility of the photo, freshness, limits (D15).** The photo is served from a random, unguessable public URL (anyone with the link sees it). ~~Other devices see a change at their next Signed-in load, with no push.~~ Superseded 2026-12-07: a profile change is pushed live to the User's other open clients (see Live updates in [user-profile.md](../../product/user-profile.md)); the transport design is [ADR-0030](0030-live-profile-updates-over-sse.md). Photo uploads are limited to 10 per hour per User ("Too many attempts"). No limit on username changes for now.
- **Accessibility (D17).** The avatar has an accessible label ("Profile photo", or the initials read out); upload progress and errors are announced to screen readers; touch targets of at least 44 pt / 48 dp / 44 px.

## Technical design

D ids are from the work item `decisions.md`.

1. **Upload flow (D18).** Three steps. (1) `POST /v1/users/me/avatar/upload` checks the declared type and size and returns a presigned PUT URL valid 5 minutes, with `Content-Type` and `Content-Length` signed, for a random key. (2) The client PUTs the file to R2. (3) `PUT /v1/users/me/avatar {key}` confirms: the API HEADs the object, stores the key and deletes the old object. The avatar changes only after confirmation (D13); R2 rejects a file that does not match the signature.
2. **Storage access (D20, D22).** The API talks to R2 over its S3-compatible HTTPS API with an R2 access key (string secrets) for presign, HEAD, list and DELETE: the same code on Bun and Workers, no R2 binding, so the Worker `Env` stays string-only ([ADR-0027](0027-staging-on-cloudflare-workers.md)). ~~The Worker `Env` stays string-only.~~ Superseded 2026-12-08: [ADR-0030](0030-live-profile-updates-over-sse.md) adds a Durable Object binding to `Env`; the R2 access itself is unchanged (no R2 binding). Requests are signed with `aws4fetch` (small WebCrypto SigV4 library, no dependencies), pinned to an exact version in `apps/api/package.json`.
3. **Public read (D19, D31).** Photos are read from the public bucket through `AVATAR_PUBLIC_BASE_URL` + key; the code reads only that variable. Staging: the custom domain `https://media-harness-staging.kevinbudain.fr` connected to the staging bucket (Cloudflare cache, no `r2.dev` rate limit). Dev: the dev bucket's `r2.dev` URL (rate limits do not matter locally and no DNS is needed). D31 supersedes D19's example subdomain.
4. **Local dev (D21).** A separate real R2 dev bucket on the owner's Cloudflare account, keys in `apps/api/.dev.vars`; reachable from web, simulators and physical phones through ngrok. Tests never touch the network (fake storage).
5. **Database (D23).** Migration `0006` adds nullable `users.username` (unique index, stored lowercase), `users.full_name` and `users.avatar_key`. No new table; the deletion cascade is unchanged. Format, reserved list and trimming live in the service. A unique violation is recognised by its constraint name, so it is not confused with `email_taken`.
6. **Contract (D24).** All under `/v1/users/me/*`, already guarded by `requireSession`:

   | Route | Body | Result |
   |---|---|---|
   | `GET /v1/users/me` | - | `{email, username, fullName, avatarUrl}` (`null` when absent), read from the database |
   | `PUT /v1/users/me/profile` | `{username \| null, fullName \| null}` | 409 `username_taken` |
   | `POST /v1/users/me/avatar/upload` | `{contentType, contentLength}` | `{uploadUrl, key, expiresAt}`, 429 `too_many_attempts` |
   | `PUT /v1/users/me/avatar` | `{key}` | confirms, 400 `avatar_not_uploaded` when the object is missing or does not match |
   | `DELETE /v1/users/me/avatar` | - | removes the photo |

   New error codes: `username_taken`, `avatar_not_uploaded`, and `storage_unavailable` (503, D30).
7. **Keys and cleanup (D25).** Key `avatars/{userId}/{uuid}.{ext}`. Confirmation rejects a key outside the User's prefix. On confirm, remove and User deletion the API lists the prefix and deletes everything except the current photo (everything on deletion), so abandoned uploads are purged too. Failures are logged and never block the request (D14).
8. **Client image pipeline (D26).** iOS (`PhotosPicker`) and Android (`PickVisualMedia`) resize every photo to at most 1024 px and send JPEG quality 0.8 (HEIC included); web sends the file as is. Display: `AsyncImage` on iOS, Coil on Android (new pinned dependency).
9. **Throttle (D27).** The existing in-memory `createThrottle` keyed by User id on the presign request, 10 per hour ([ADR-0012](0012-login-and-sign-up-throttling.md)). It is per isolate on Workers: accepted for staging like the login limits ([ADR-0027](0027-staging-on-cloudflare-workers.md) D4), to harden before production.
10. **Direct PUT (D28).** Web: a plain `fetch` PUT in a requests module, the first recorded exception to "no hand-written `fetch`"; the bucket CORS allows PUT and GET from the staging origin and `http://localhost:5173`. iOS and Android reuse their `HTTPSession` with a request that carries no Bearer token, so the API token never goes to R2.
11. **Test seams and logs (D29).** One new API port `AvatarStorage` (presign, head, list, delete) with an in-memory fake for service and route tests; the R2 adapter is tested with a fake `fetch` (Mailjet pattern). Clients use their existing mocks. Log events, ids only: `profile_updated`, `avatar_upload_requested`, `avatar_set`, `avatar_removed`, `avatar_throttled`, `avatar_cleanup_failed`.
12. **Configuration (D30).** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `AVATAR_PUBLIC_BASE_URL`. Required outside development (startup fails fast). In development, when absent the API starts and only the photo endpoints answer 503 `storage_unavailable`. On staging they are GitHub `staging` environment secrets ([ADR-0027](0027-staging-on-cloudflare-workers.md) D8). The owner provisions buckets, keys, domain and CORS from the README section "Avatar storage (Cloudflare R2)".

## Rationale

A username separate from the email gives the planned friend system a shareable key without account enumeration. Forced lowercase removes `Kevin_B` / `kevin_b` ambiguity. Initials avoid hosting a default image. A public unguessable URL is the simplest to serve and cache. Name and photo are not sensitive, so no password or email notice. A failed storage delete never blocks a User's deletion.

## Alternatives Considered

- Display name only: no search key for friends.
- Searching friends by email: account enumeration and personal data exposure.
- Gravatar or a default image: third-party dependency or hosted asset for no gain.

## Consequences

- The "profile management" out-of-scope lines of ADR-0010 and ADR-0023 no longer hold.
- The Signed-in screen gains a profile card and an "Edit profile" button; each client gains a Profile screen.
- User deletion now also removes an object outside the database, best effort.
- Photos are public by link; a User cannot make them private.
- Known limits: the upload throttle is per isolate on Workers, so it is weak on staging and must be hardened (shared store) before production, like the login throttle. Photos are served from a public URL and cannot be made private. The API depends on R2 being reachable: photo endpoints answer 503 `storage_unavailable` when it is not configured. Android converts HEIC only from Android 9 (API 28, platform HEIF decoding); on Android 8.0–8.1 a HEIC photo gets the photo-limits message (accepted at review, code-review-11).
- A new pinned dependency per platform (`aws4fetch` in the API, Coil on Android); a first hand-written web `fetch` exception for the direct PUT.
- Staging gains five secrets, a media custom domain and two buckets (dev, staging) to provision by hand.
- Out of scope: other Users seeing a profile, search and the friend system, production, crop tools, Gravatar, username at sign-up, a limit on username changes, push of email change or remote log out.

## History

| Date | Change |
|---|---|
| 2026-12-06 | Created |
| 2026-12-06 | Added the technical design (D18-D31): R2 presigned upload, contract, storage, configuration |
| 2026-12-06 | Recorded the Android 8 HEIC limit accepted at review |
| 2026-12-07 | D15 "no push" superseded by live profile updates on web, iOS and Android (product decision; transport design in [ADR-0030](0030-live-profile-updates-over-sse.md)) |
| 2026-12-08 | D20 "Worker `Env` stays string-only" superseded by ADR-0030 (Durable Object binding) |
