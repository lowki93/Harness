# 0039 - Passkey as an opt-in second factor

**Status:** Accepted
**Date:** 2026-12-18

## Context

A User logs in with an email and a password ([ADR-0010](0010-accounts-email-password-self-sign-up.md), [ADR-0014](0014-auth-mechanism-and-contract.md)) and nothing else stands between a leaked password and the account. MFA was out of scope in ADR-0010 and [ADR-0024](0024-password-reset-by-emailed-code.md). The work item `20261218-passkey-2fa` adds a passkey as a second factor. Product and functional decisions are recorded here; storage, libraries and endpoints are decided later in the plan. Behaviour for the User is described in [two-factor-passkeys.md](../../product/two-factor-passkeys.md).

## Decision

| # | Decision |
|---|---|
| D1 | The passkey is a second factor only: password first, then passkey. Passwordless log in is out of scope. |
| D2 | Opt-in: 2FA is off by default and turns on when a User registers a first passkey from Sign-in & security. Users without a passkey see no change. |
| D3 | The second-factor step runs at log in on web, iOS and Android. Adding and removing passkeys is web-only; the mobile Security screens show status (on/off, number of passkeys) and point to the web (D18 of the work item). |
| D4 | Lost passkey: an emailed code replaces the passkey at that log in. |
| D6 | A User has several passkeys (up to 10), each named and removable. |
| D10 | A password reset for a User with 2FA sets the new password and ends every session but does not sign the User in; they then log in with password plus a second factor. Users without 2FA keep the sign-in of [ADR-0024](0024-password-reset-by-emailed-code.md). |
| D11 | Adding or removing a passkey needs the current password, with the throttle of change email and password (5 failures per 15 minutes). Removing the last passkey turns 2FA off. |
| D12 | Existing sensitive actions (change email, change password, delete User) stay protected by the current password only; no passkey step-up. |
| D13 | Three new security notice emails: passkey added, passkey removed, logged in with the email backup code. |
| D14 | Log in with 2FA: after the correct password no session exists yet; the second-factor step asks for the passkey or an emailed code. The session and the new sign-in notification come only after the second factor. A wrong password returns today's error and never reveals whether 2FA is on. |
| D16 | On iOS and Android the passkey is completed in a browser sheet on the web origin, or the User enters the email code natively; the app then receives its session. |
| D20 | Using the email backup code completes only that log in: it does not turn 2FA off or remove a passkey, and it sends the backup-code notice. |

## Rationale

The request is a second factor against a leaked password; passwordless would double the flows (D1). Opt-in locks no existing User out and needs no enrolment flow on three platforms (D2). Native mobile passkeys are blocked by missing iOS Associated Domains and a placeholder Android fingerprint ([known-issues](../../known-issues.md)), so mobile completes the passkey on the web and management stays on web (D3, D16). Email recovery is the owner's choice for simplicity (D4); several passkeys reduce reliance on it (D6). Reset signing in would let the emailed code alone bypass 2FA (D10). Re-confirmation and notices follow the house patterns of [ADR-0023](0023-edit-email-and-password.md), [ADR-0025](0025-user-deletion.md) and [ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md) (D11, D13). A pending step without a session mirrors the verification token of ADR-0014 and avoids disclosing 2FA status (D14). The backup code must not silently weaken the account, and the User is told (D20).

## Alternatives Considered

- Passkey for passwordless log in (D1): doubles the flows, out of the request.
- Mandatory 2FA (D2): needs a forced enrolment flow on three platforms.
- Recovery without email, or step-up on sensitive actions (D12): would block mobile until native passkeys work.

## Consequences

- Log in gains a pending, session-less step on the API and all three clients; the new sign-in notification ([ADR-0032](0032-notifications-types-channels-and-settings.md)) moves after the second factor.
- Three new emails join the Mailjet template set.
- Password reset forks on 2FA: a User with 2FA lands on Log in.
- Mobile users depend on the web origin for the passkey step.

**Accepted limits and revisit triggers**

| Limit | Revisit when |
|---|---|
| D4: password plus mailbox access gets past 2FA; 2FA protects against a leaked password, not a compromised mailbox | the product gets real users |
| D12: no passkey step-up on sensitive actions | native mobile passkey management exists |
| D3: passkey management is web-only | iOS Associated Domains and a real Android fingerprint exist |

## History

| Date | Change |
|---|---|
| 2026-12-18 | Created |
| 2026-12-19 | Implementation decisions (library, storage, mobile handoff, API contracts) recorded in [ADR-0040](0040-passkey-second-factor-implementation.md) |
