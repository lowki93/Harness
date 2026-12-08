# 0031 - Code emails carry a link that prefills the code

**Status:** Accepted
**Date:** 2026-12-08

## Context

The three code emails (sign-up, password reset, email change) hold only a 6-digit code the User copies by hand ([ADR-0022](0022-signup-email-verification-by-code.md) D6, [ADR-0024](0024-password-reset-by-emailed-code.md) D3 rejected a link). Reading the email on the same device makes the copy step friction. This ADR records the product and functional decisions; the technical design is pending. D ids are from the work item `decisions.md`.

## Decision

- **Shortcut, not a magic link (D1).** The email holds a button that opens the app (or web) on the code screen with the code prefilled. The User still taps Verify; nothing signs in or verifies by itself ([ADR-0020](0020-auth-form-validation-timing-and-button-gating.md) D18). The code stays the primary mechanism and can still be typed.
- **Emails (D2).** `signup-code`, `password-reset-code` and `email-change-code`.
- **Platforms (D3).** iOS (universal links), Android (App Links) and web, in the same feature (parity, [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md)).
- **Same device only (D4).** The link works where the flow is pending in memory; elsewhere a fallback. Cross-device is out of scope until users get stuck. The verification token stays client-held and out of the link ([ADR-0022](0022-signup-email-verification-by-code.md) D19), so the URL is never a bearer credential.
- **Environments (D5).** Staging and dev (the console mailer prints the link). Production is out of scope until a production domain exists.
- **Web relay (D7).** The link opens a new tab without the pending flow; it hands the code to the open Harness tab with a pending flow of the same kind, which prefills its code field, and the new tab says so. No such tab answers: the no-pending behaviour (D9). The token stays in memory.
- **Pending flow (D8).** With a matching signup, reset or email-change flow pending on this client, the link shows that flow's code screen with the code prefilled. Verify is not pressed; wrong, expired or used code errors are unchanged.
- **No pending flow (D9).** The client lands where it goes today without a pending flow (log in or home) with a notice: open the link on the device where you asked for the code, or type the code there. A pending flow of another kind is left untouched.

## Rationale

Removes copying the code with no new token model: the link carries only the code the User could type, so it adds no secret. Auto-verify would make the URL a bearer credential (mail scanner prefetch, history) and is rejected. Relaying on web keeps the token in memory.

## Alternatives Considered

- Magic link or auto sign-in: rejected, bearer URL and new token model.
- Cross-device link carrying the token: rejected for now (D4).

## Consequences

- Reverses the "no link" parts of ADR-0022 (D6) and ADR-0024 (D3); amended in place.
- The email templates gain a link variable (see [ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md) history), and the iOS, Android and web clients and a hosted association setup are needed.
- **Pending technical design.** URL shape, code in query or fragment, base URL configuration, association file hosting, and the cross-tab mechanism are not decided; a later update of this ADR records them.

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created (product and functional decisions D1-D5, D7-D9); tech design pending |
