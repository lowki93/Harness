# 0020 - Auth forms: validation on focus change, submit button gated on validity

**Status:** Accepted
**Date:** 2026-12-02

## Context

On log in and sign up, validation ran only at submit and errors stayed while the person edited. The submit button was disabled only while a request was in flight. The work item `auth-form-validation` (D1-D9) changes when validation runs and when the button is enabled, on all three clients. Field rules, API and contract are unchanged.

## Decision

- Web, iOS and Android behave the same (D1). Scope is the Log in and Sign up screens only; existing field rules, API and error copy stay (D2).
- The submit button is disabled until the form is valid, recomputed on every change (D4):
  - Log in: trimmed email and password both non-empty. No email format or length check, so log in never reveals the sign-up rules and a malformed email keeps the incorrect-credentials handling (D3, [ADR-0010](0010-accounts-email-password-self-sign-up.md)).
  - Sign up: email valid (existing client rule), password 8 to 128 characters, confirmation equal to the password (D5).
- A field error appears when the person leaves a field they edited and it is invalid; it disappears as soon as the value becomes valid while typing. Untouched fields never show an error (D4).
- Keyboard submit (Enter / Done) on an invalid form sends nothing and shows the error of every invalid field (D7).
- Web: the disabled submit button uses `aria-disabled` (dimmed, focusable); a click sends nothing and shows every invalid field's error, like Enter, like the loading state, not native `disabled`, so Enter in a field still reaches the form and shows the errors (D11).
- Consequences of these choices, also decided:
  - Log in field errors use new per-field copy "Enter your email" and "Enter your password", with the error border (D8).
  - When the password loses focus and the confirmation was already edited, the mismatch error is refreshed (D6).
  - Unchanged: button disabled while sending, server errors in the banner, autofill enables the button without a focus change, disabled button uses the design-system disabled state and is announced to screen readers (D9, [ADR-0019](0019-cross-platform-design-system.md)).

## Rationale

Gating the button gives immediate feedback that the form is not ready; checking on focus change avoids nagging while typing; live clearing shows a fix at once. Reusing the existing sign-up rules and keeping log in to non-empty checks avoids new rules and keeps the log in privacy stance.

## Alternatives Considered

- Validate on every keystroke: scolds people before they finish typing.
- Apply the sign-up format and length rules on log in: would disclose the sign-up rules.
- Keep the button enabled and rely on errors at submit: the status quo, no hint that the form is not ready.
- Web native `disabled` button: blocks implicit submission (Enter) and drops the button from the tab order.

## Consequences

- The log in empty-field banner "Enter your email and password" is retired in favour of per-field errors.
- Each client keeps its own form state logic (touched, valid), so the three must stay aligned by hand.
- The web sign-up email regex still differs from iOS and Android (known gap, out of scope).

## History

| Date | Change |
|---|---|
| 2026-12-02 | Created |
| 2026-12-02 | Web disabled button via aria-disabled (D11) |
| 2026-12-02 | D11 reworded: a click on the incomplete web button shows every invalid field's error, it is not ignored |
