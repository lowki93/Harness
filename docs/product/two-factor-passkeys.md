# Two-factor authentication with passkeys

Opt-in second factor at log in, decided in [ADR-0039](../tech/adr/0039-passkey-as-an-opt-in-second-factor.md). The second-factor step works on web, iOS and Android; passkeys are added and removed on the web only.

## What a User gets

A leaked password alone no longer opens the account. A User turns on **two-factor authentication (2FA)** by registering a **passkey** on the web **Passkeys** page (Sign-in & security › Passkeys). From then on, log in takes the password and a **second factor**: the passkey, or an emailed backup code. Users who add no passkey see no change anywhere.

## Managing passkeys (web only)

On the **Passkeys** page (`/account/security/passkeys`), opened from Sign-in & security.

- **Add**: Add a passkey, then the current password, then a name (prefilled with a sensible default, not editable after), then the browser passkey prompt. The passkey is listed with name, date added and last used. The first passkey turns 2FA on. The User's other sessions stay open.
- **Limit**: up to 10 passkeys per User; at 10 the Add action is disabled with a message that the limit is reached.
- **Remove**: a Remove action per passkey, then the current password. Removing the last passkey first warns that 2FA will be turned off, and does so when confirmed.
- **Password check**: same throttle as change email and password (5 failures per 15 minutes).
- **Emails**: a notice goes out when a passkey is added, when one is removed, and when the email backup code was used to log in.

## Logging in with 2FA

1. The User submits email and password. A wrong password gives today's error and never reveals whether 2FA is on.
2. With the correct password and at least one passkey, no session exists yet. The **second-factor step** offers the passkey or "receive a code by email".
3. When the second factor succeeds, the session is created, the new sign-in notification fires and the passkey's last use is updated.

Rules:

- A cancelled or failed passkey keeps the User on the step, to retry or switch to the email code.
- The step expires after 5 minutes; the User enters the password again.
- 5 wrong email codes end the step and send the User back to the password.
- The **email backup code** completes only that log in: it does not turn 2FA off or remove a passkey, and it sends the notice email.
- An unverified email goes through email verification first, then the second-factor step.
- Password reset for a User with 2FA sets the new password and ends every session but does not sign the User in; they log in with password plus a second factor. Without 2FA, reset behaves as before ([users-login-logout.md](users-login-logout.md)).
- Deleting the User deletes their passkeys.

## On iOS and Android

- Log in: the passkey is completed in a browser sheet on the web origin, or the User enters the email code in the app; the app then holds its session.
- Sign-in & security shows "Two-factor authentication: on / off, N passkeys" and a pointer to manage passkeys on the web. No add or remove action.

## Accessibility

The second-factor step and the passkey list are usable with a keyboard and a screen reader on all three platforms, like the existing auth screens.

## Known limits

| Limit | Revisit when |
|---|---|
| A compromised mailbox plus the password gets past 2FA through the email backup code | the product gets real users |
| Change email, change password and delete User still ask for the current password only, no passkey | native mobile passkey management exists |
| Passkeys cannot be added or removed on iOS and Android | iOS Associated Domains and a real Android fingerprint exist ([known-issues](../known-issues.md)) |

## Out of scope

Passwordless log in, TOTP, SMS or any other factor, mandatory 2FA, admin tooling over passkeys, managing passkeys on iOS and Android, renaming a passkey after it is added.
