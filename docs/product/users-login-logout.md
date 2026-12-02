# Users: sign up, log in, log out

Available on web, iOS and Android, backed by the API. Decisions: [ADR-0020](../tech/adr/0020-auth-form-validation-timing-and-button-gating.md) (form validation timing), [ADR-0010](../tech/adr/0010-accounts-email-password-self-sign-up.md), [ADR-0014](../tech/adr/0014-auth-mechanism-and-contract.md) (routes: `POST /v1/auth/sign-up`, `POST /v1/auth/log-in`, `POST /v1/auth/log-out`, `GET /v1/users/me`), [ADR-0013](../tech/adr/0013-account-sessions-sliding-30-day-expiry.md), [ADR-0012](../tech/adr/0012-login-and-sign-up-throttling.md).

## Screens

- **Startup** (native only): while the session loads, the `H_` monogram with a small spinner.
- **Log in** (opening screen when signed out): brand header (monogram + "Harness"), labelled email and password fields, password with an eye icon button ("Show password" / "Hide password"), error banner, submit, footer "No account yet? Sign up".
- **Sign up**: brand header, email, password (hint "8 to 128 characters"), confirm password, submit, footer "Already have an account? Log in" (also on iOS). Success signs the person in at once.
- **Signed-in screen**: brand header, "Signed in as" with the email in monospace in a card, and Log out as a secondary (outlined) button at the bottom. Nothing else is protected yet.
- The mobile "Hello World" is gone. On web the API status shows as a discreet footer indicator on every screen, see [health-and-skeleton.md](health-and-skeleton.md).
- Look: tech dark with a teal accent and monospace details, light and dark following the system setting on all three apps ([ADR-0019](../tech/adr/0019-cross-platform-design-system.md)). The web form sits in a centred card up to 400 px wide, full width on small screens.
- Web redirects: a signed-in user opening Log in or Sign up goes to the signed-in screen; a signed-out user opening the signed-in screen goes to Log in.

## Rules

- Form validation (same on all three apps, [ADR-0020](../tech/adr/0020-auth-form-validation-timing-and-button-gating.md)):
  - The submit button is disabled until the form is valid, and reacts on every change. Log in: trimmed email and password both non-empty (no format or length check, so log in never reveals the sign-up rules). Sign up: valid email, password of 8 to 128 characters, confirmation equal to the password.
  - A field is checked when the person leaves it after editing it: if invalid, its error shows under it. The error disappears as soon as the value becomes valid, without leaving the field. A field never edited shows no error.
  - On sign up, when the password loses focus and the confirmation was already edited, the mismatch error is updated.
  - Enter / Done on an invalid form sends nothing and shows the error of every invalid field.
  - Password-manager autofill enables the button without a focus change. A request in flight still disables the button with its spinner; server errors stay in the banner.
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
| Sign up rejected by the server as invalid input (all apps) | Enter a valid email address and a password of 8 to 128 characters |
| Log in field left empty (under the field, nothing sent) | Enter your email; Enter your password |
| Sign up field errors (under the field) | Enter a valid email address; Password must be 8 to 128 characters; Passwords do not match |
| Server or network failure | Something went wrong, try again later (input kept) |
| Throttled | Too many attempts, try again later |
| Session expired (30 days unused) | Your session has expired, please log in again |

Placement: field errors show under their field with an error border; every other error (incorrect credentials, throttled, session expired, unexpected failure, email taken, server-rejected sign up) shows in an error banner with an icon above the submit button. All are announced to screen readers.

## Throttling

5 failed log ins for one email within 15 minutes block that email for 15 minutes, even with the right password. Sign up is limited to 10 per IP address per hour.

## Accessibility and UX

Labelled fields, keyboard submit (Enter / Done), a disabled submit button announced as disabled (design-system disabled state), errors announced to screen readers, password masked by default, password-manager autofill, while a request runs the submit button (Log in, Sign up, Log out) keeps its label, shows an inline spinner and is disabled and busy.

Also: WCAG AA contrast in light and dark, visible teal focus ring, interactive targets of at least 44 pt / 48 dp / 44 px.

## Out of scope

Password reset or change, SSO or social log in, MFA, roles and permissions, profile management, email verification, user deletion, log out from all devices, analytics.

## Known risks

- A stolen session stays valid until it expires (30 days without use) or its device logs out; a log out whose server call failed leaves that session valid server-side until it expires.
- No email verification: anyone can sign up with an email they do not own.
