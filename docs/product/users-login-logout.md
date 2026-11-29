# Users: sign up, log in, log out

Available on web, iOS and Android, backed by the API. Decisions: [ADR-0010](../tech/adr/0010-accounts-email-password-self-sign-up.md), [ADR-0014](../tech/adr/0014-auth-mechanism-and-contract.md) (routes: `POST /v1/auth/sign-up`, `POST /v1/auth/log-in`, `POST /v1/auth/log-out`, `GET /v1/users/me`), [ADR-0013](../tech/adr/0013-account-sessions-sliding-30-day-expiry.md), [ADR-0012](../tech/adr/0012-login-and-sign-up-throttling.md).

## Screens

- **Log in** (opening screen when signed out): email, password with show/hide toggle, link to Sign up.
- **Sign up**: email, password, confirm password, link back to Log in. Success signs the person in at once.
- **Signed-in screen**: the user email and a Log out button. Nothing else is protected yet.
- The mobile "Hello World" is gone. On web the API status line stays visible on every screen.
- Web redirects: a signed-in user opening Log in or Sign up goes to the signed-in screen; a signed-out user opening the signed-in screen goes to Log in.

## Rules

- Email: trimmed, case-insensitive, format-checked. Password: 8 to 128 characters, no other rule. The client checks the confirmation matches before sending; the API enforces the same rules.
- A user session survives restarts and reloads and expires after 30 days without use; each use extends it. An expired session sends the person to Log in with the message "Your session has expired, please log in again". There is no refresh token.
- At launch with a stored session, the app shows the signed-in screen from the locally kept email (works offline), then checks with the server. Not authenticated: back to Log in, local state cleared, no message. Network error: stays signed in.
- Log out invalidates the session on the server for this device only; other devices stay signed in. If the server call fails, the client still clears local state and shows Log in.

## Errors and messages (English)

| Case | Message |
|---|---|
| Wrong password or unknown email | Incorrect email or password |
| Sign up with a taken email | An account already exists with this email |
| Passwords differ (client side, nothing sent) | Passwords do not match |
| Server or network failure | Something went wrong, try again later (input kept) |
| Throttled | Too many attempts, try again later |
| Session expired (30 days unused) | Your session has expired, please log in again |

## Throttling

5 failed log ins for one email within 15 minutes block that email for 15 minutes, even with the right password. Sign up is limited to 10 per IP address per hour.

## Accessibility and UX

Labelled fields, keyboard submit (Enter / Done), errors announced to screen readers, password masked by default, password-manager autofill, submit disabled with a progress indicator while a request runs.

## Out of scope

Password reset or change, SSO or social log in, MFA, roles and permissions, profile management, email verification, user deletion, log out from all devices, analytics.

## Known risks

- A stolen session stays valid until it expires (30 days without use) or its device logs out; a log out whose server call failed leaves that session valid server-side until it expires.
- No email verification: anyone can sign up with an email they do not own.
