# 0032 - Notifications: types, channels and settings

**Status:** Accepted
**Date:** 2026-12-13

## Context

A User has no way to notice activity on their account as it happens; only a few security emails exist. The work item `20261213-notifications` adds Notifications. This ADR records the product-level decisions that shape the API and the clients.

## Decision

- **Types (D1).** Two notification types in v1: new sign-in and device logged out. Password changed, email changed and account deleted stay security emails only; code emails stay transactional.
- **New sign-in trigger (D12).** Created on every new User session (log in, sign-in after password reset), except the first session opened by sign-up verification. It does not depend on the User-Agent device label.
- **Device logged out.** Created per revoked Device when another Device ends it (log out of all other devices creates one per Device); logging out of one's own Device creates nothing (D23).
- **Channels and settings (D2, D8, D20).** A type x channel matrix: one switch per type per channel (email, push), stored per User and the same on web, iOS and Android. Every switch is on by default for new and existing Users. The in-app list always receives every notification (D7).
- **Security emails (D3).** Password changed, email changed and account deleted emails cannot be turned off and are not covered by settings.
- **Push (D6, D11, D22).** Android only (FCM). No push on web or iOS in v1. A push goes to every signed-in Android Device of the User holding a Push registration, except the session that triggered the event; a logged-out Device loses its Push registration. The owner provides the Firebase project (`google-services.json`, server service account in the GitHub `staging` environment); until then the push code ships and sends nothing.
- **Unread (D13).** Each notification starts unread; the entry point shows an unread count; showing the Notifications page marks all read.
- **Retention (D14).** Notifications are kept until the User is deleted; the page shows the 50 most recent. No pagination or expiry (known limit).
- **Saving and deletion (D25).** Each switch saves at once; on failure it reverts and an error shows. Deleting the User deletes its notifications, settings and Push registrations ([ADR-0025](0025-user-deletion.md)).
- **Out of scope (D10).** Announcements, digests, SMS, quiet hours, per-device push settings, admin broadcast, web push, iOS push.

## Rationale

Only the identity context exists, so account activity is the natural content. A matrix gives control per type without a switch per channel. Security emails guard against account takeover, so they must not be silenceable. Android is the only platform with push available without a paid Apple account or extra infrastructure; tying push tokens to sessions links them to Devices ([ADR-0028](0028-device-list-and-remote-log-out.md)). Low volume (two types) avoids a scheduled cleanup job.

## Alternatives Considered

- Web Push plus Android (D4): dropped, the owner wants no web push.
- One switch per channel: too coarse.
- Letting settings hide items from the in-app list: the list is the record of account activity.
- Deriving "new sign-in" from an unseen device label: spoofable.

## Consequences

- iOS push is a known limit ([known-issues.md](../../known-issues.md), D5).
- Email failure must not fail the causing action.
- No pagination: revisit if volume grows.
- Background work must stay compatible with the Workers free plan ([ADR-0027](0027-staging-on-cloudflare-workers.md)).

## History

| Date | Change |
|---|---|
| 2026-12-13 | Created |
