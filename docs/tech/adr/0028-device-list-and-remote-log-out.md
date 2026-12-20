# 0028 - Device list and remote log out

**Status:** Accepted
**Date:** 2026-12-06

## Context

A User session lasts until its device logs out or 30 days without use ([ADR-0013](0013-account-sessions-sliding-30-day-expiry.md)). A User cannot see where they are signed in, and the only way to end other User sessions is a password change or reset ([ADR-0023](0023-edit-email-and-password.md), [ADR-0024](0024-password-reset-by-emailed-code.md)). A lost phone or a browser left open stays valid for up to 30 days. [ADR-0013](0013-account-sessions-sliding-30-day-expiry.md), [ADR-0023](0023-edit-email-and-password.md) and [ADR-0025](0025-user-deletion.md) left a user-facing log out from other devices out of scope. The work item `session-management` settles product and functional behaviour here.

## Decision

- **Scope (D1).** A signed-in User sees their active User sessions as Devices, logs out one other device, and logs out all other devices. API, web, iOS and Android ship together ([ADR-0020](0020-auth-form-validation-timing-and-button-gating.md) spirit: same behaviour everywhere).
- **Current device stays (D2).** "Log out of all other devices" ends every User session of the User except the current one, like the Password change. This device is logged out with the existing Log out button, which is unchanged.
- **Device data (D3).** Each User session records a label derived from the User-Agent when it is opened (browser + OS, or the Harness iOS/Android app). The list shows the label, signed-in date, last active date (day precision) and a "This device" marker. No IP address or location is stored. A User session opened before this feature is labelled "Unknown device" (D10).
- **No password (D5).** Neither action asks for the current password: revoking reduces access, and the worst case is a thief logging the owner out, who logs back in with the password.
- **Unknown, ended or foreign id (D9).** Logging out a session id that is already ended, unknown or belongs to another User answers success (`204`) and ends nothing of any other User. A User can never read or end another User's session, and the answer leaks nothing about existence.
- **Behaviour details.**
  - Confirmation (D6): none for one device; a system dialog "Log out of all other devices?" for the bulk action.
  - Revoked device (D8): lands on Log in with no message at its next request, as after a password change; no push revocation.
  - Logs (D12): `user_session_revoked` and `other_user_sessions_revoked`, ids and a count only; no email sent after a revocation.
  - Copy (D12): the UI says "Log out", never "Sign out"; glossary term "Device".
- **Label storage (D14).** When a User session opens, the API derives the label from the `User-Agent` header with a small in-house matcher (no dependency) and stores only the label, in a nullable `user_sessions.device_label` column (migration 0005). The raw User-Agent is never stored. iOS sends `User-Agent: Harness-iOS/<version> (iPhone|iPad)` and Android `Harness-Android/<version>`, since their default User-Agents name neither the app nor the device type. A `null` label shows as "Unknown device" on the client.
- **Contract (D15).** Behind the `/v1/sessions/*` session middleware (moved off `/v1/users/me` on 2026-12-20):
  - `GET /v1/sessions` → `200 {sessions: [{id, label | null, signedInAt, lastActiveAt, current}]}`, non-expired sessions of the caller only.
  - `POST /v1/sessions/{id}/log-out` → `204`; unknown, ended or foreign id → `204` with no effect; malformed id → `400 invalid_input`; the current id → same as Log out, cookie cleared.
  - `POST /v1/sessions/log-out-others` → `204`, reusing the Password change's "delete others" primitive.

## Rationale

Closes the known risk of a stolen session staying valid for 30 days without forcing a password change. Same semantics as the Password change keep one mental model. Storing only a UA-derived label avoids new personal data (an IP address) with no retention rule. Idempotent `204` adds no error code and no existence leak.

## Alternatives Considered

- Include the current device in "log out of all": rejected, the User would lose the device they act from (D2).
- Require the current password: rejected, revoking reduces access (D5).
- Store IP address or location: rejected, new personal data with no retention rule (D3).
- Renaming, history of ended sessions, a new-sign-in alert email, instant push revocation: out of scope (D4); revisit if users report stolen-device cases.

## Consequences

- A stolen session can be ended from the Devices screen; the thief's device finds out only at its next request.
- Pre-feature sessions all show as "Unknown device".
- "Last active" has day precision, since `last_used_at` is written at most once a day ([ADR-0013](0013-account-sessions-sliding-30-day-expiry.md)).
- Each client gains a Devices screen and a "Devices" button on the Signed-in screen.
- The "no log out from all devices" statements of ADR-0013, 0023 and 0025 no longer hold.

## History

| Date | Change |
|---|---|
| 2026-12-06 | Created |
| 2026-12-06 | Technical shape added: label storage (D14) and contract (D15) |
| 2026-12-20 | Routes moved to `/v1/sessions`, `/v1/sessions/{id}/log-out`, `/v1/sessions/log-out-others`; old `/v1/users/me/sessions*` paths answer 404, no aliases; bodies and statuses unchanged, see [0014](0014-auth-mechanism-and-contract.md) |
