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
- **Visibility of the photo, freshness, limits (D15).** The photo is served from a random, unguessable public URL (anyone with the link sees it). Other devices see a change at their next Signed-in load, with no push. Photo uploads are limited to 10 per hour per User ("Too many attempts"). No limit on username changes for now.
- **Accessibility (D17).** The avatar has an accessible label ("Profile photo", or the initials read out); upload progress and errors are announced to screen readers; touch targets of at least 44 pt / 48 dp / 44 px.

## Technical design

_To be completed by the tech plan of this work item (`agentic-to-plan`). Not decided here: photo storage and upload mechanism, public URL form, API contract and routes, database changes, username uniqueness and reserved-list enforcement, upload rate limiting, local-dev story, observability events, client implementation._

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
- Out of scope: other Users seeing a profile, search and the friend system, production, crop tools, Gravatar, username at sign-up, a limit on username changes, push of changes to other devices.

## History

| Date | Change |
|---|---|
| 2026-12-06 | Created |
