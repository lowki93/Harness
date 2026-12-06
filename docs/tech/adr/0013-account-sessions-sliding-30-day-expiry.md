# 0013 - User sessions: sliding 30-day expiry, per-device revocation

**Status:** Accepted
**Date:** 2026-11-28

## Context

[0011](0011-account-sessions-no-expiry-per-device-revocation.md) chose sessions that never expire. The user reopened that choice for a 30-day limit (D24, supersedes D11). The rest of 0011 (D12, D14, D16) still holds and is restated here.

## Decision

- A session expires after 30 days without use. Each authenticated call extends it, with at most one database write per day (`last_used_at`, D29). The web cookie is renewed with it.
- An expired session is refused with `401 session_expired`; the client goes to Log in and shows "Your session has expired, please log in again".
- No refresh token.
- Log out invalidates the session on the server for this device only; other devices stay signed in. The client clears local state and returns to Log in even if the server call fails (D12).
- Any other "not authenticated" answer sends the client to Log in, local state cleared, no message (D14).
- At launch with a stored session, the app shows the signed-in screen at once from the locally kept email, then checks with the server: not authenticated goes to Log in; a network error keeps the user signed in (D16).

## Rationale

Sliding expiry keeps active users signed in with a single token.

## Alternatives Considered

Refresh token: rejected, it needs a second token, a refresh endpoint and replay logic on three clients.

## Consequences

- A stolen session is valid until it expires or its device logs out.
- A log out whose server call failed leaves that session valid server-side until it expires.
- No log out from other devices (superseded in part: a User can now list their devices and log out one or all others, [ADR-0028](0028-device-list-and-remote-log-out.md)).

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created; supersedes 0011 |
| 2026-11-29 | Domain term Account session replaced by User session (D38) |
| 2026-12-04 | A password change revokes every other session of the User, the current device stays signed in ([ADR-0023](0023-edit-email-and-password.md) D9); still no user-facing log out from all devices |
| 2026-12-06 | "No log out from all devices" no longer holds: see [ADR-0028](0028-device-list-and-remote-log-out.md) |
