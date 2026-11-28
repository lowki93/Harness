# 0011 - Account sessions: no expiry, server-side per-device revocation

**Status:** Superseded by [0013](0013-account-sessions-sliding-30-day-expiry.md)
**Date:** 2026-11-28

## Context

Once a person signs in, the apps must decide how long that sign-in lasts and what log out does (D11, D12, D14, D16). The term "Account session" in the glossary names a user's sign-in, distinct from the mobile `HTTPSession` / `HttpSession` network seam. No technical mechanism is chosen here.

## Decision

- An account session has no time-based expiry: the person stays signed in across app restarts and page reloads until they log out (D11).
- Log out invalidates the account session on the server so it cannot be reused, and ends only this device or browser. Several simultaneous sign-ins are allowed; other devices stay signed in (D12).
- The client clears its local state and returns to Log in even if the server call fails (D12).
- Any call answered "not authenticated" sends the client back to Log in with local state cleared and no message (D14).
- At launch with a stored session, the app shows the signed-in screen at once from the locally kept email, then checks the session with the server: not authenticated goes to Log in; a network error keeps the user signed in (D16).

## Rationale

User choice for no expiry; server-side revocation on log out is then the only end of a session. The user must never be stuck signed in, hence the local clear on failure. Offline must not lock the user out.

## Consequences

- Known risk (D11): a stolen session stays valid until its device logs out. Revisit if the app stores sensitive data.
- Known risk (D11 with D12): a log out whose server call failed leaves that session valid server-side.
- No log out from all devices.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
| 2026-11-28 | Superseded by 0013: no-expiry replaced by a sliding 30-day expiry (D24) |
