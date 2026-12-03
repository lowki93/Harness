# Users: sign up, log in, log out

Available on web, iOS and Android, backed by the API. Decisions: [ADR-0022](../tech/adr/0022-signup-email-verification-by-code.md) (email verification by code), [ADR-0020](../tech/adr/0020-auth-form-validation-timing-and-button-gating.md) (form validation timing), [ADR-0010](../tech/adr/0010-accounts-email-password-self-sign-up.md), [ADR-0014](../tech/adr/0014-auth-mechanism-and-contract.md) (routes: `POST /v1/auth/sign-up`, `POST /v1/auth/log-in`, `POST /v1/auth/log-out`, `GET /v1/users/me`), [ADR-0013](../tech/adr/0013-account-sessions-sliding-30-day-expiry.md), [ADR-0012](../tech/adr/0012-login-and-sign-up-throttling.md).

## Screens

- **Startup** (native only): while the session loads, the `H_` monogram with a small spinner.
- **Log in** (opening screen when signed out): brand header (monogram + "Harness"), labelled email and password fields, password with an eye icon button ("Show password" / "Hide password"), error banner, submit, footer "No account yet? Sign up".
- **Sign up**: brand header, email, password (hint "8 to 128 characters"), confirm password, submit, footer "Already have an account? Log in" (also on iOS). Success does not sign the person in: it shows the Check your email screen.
- **Check your email**: shown after sign up, and after a log in or a sign up that needs a code. Brand header, "We sent a 6-digit code to" with the email, six single-digit boxes (one field named "Verification code" for screen readers, focus on the first box), hint "Valid for 15 minutes", error banner, Verify, "Resend code", footer "Wrong email? Back to log in". Digits fill the next box, backspace goes back one box, pasting or autofilling a 6-digit code fills all boxes. Verify is disabled until all six digits are present and never submits by itself. Resend code sends a new code and is disabled for 60 seconds, showing "Resend code in m:ss"; screen readers hear when the countdown starts and ends, not every second. "Back to log in" shows Log in and sends nothing. Leaving the screen any other way (web refresh, killing the app, going back) also lands on Log in. Mockups: `docs/design/mockups/CheckEmail*.dc.html` (light and dark).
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

## Email verification

- A person must prove they own their email before using the app. Sign up creates an unverified user, opens no session and emails a 6-digit code ([ADR-0022](../tech/adr/0022-signup-email-verification-by-code.md)). An unverified user never holds a session.
- The email is plain text in English, subject "Your Harness verification code"; it contains the code, says it is valid for 15 minutes and to ignore it if you did not sign up, and has no link.
- A code is valid for 15 minutes. Only one code is active per user: sending a new one voids every earlier code. 5 wrong codes burn the code; a burnt or expired code answers "This code has expired, send a new one" until a new code is sent, even if the right code is typed.
- A correct code verifies the user for good and signs them in at once, like a log in.
- Log in of an unverified user with the right password opens no session: a new code is sent and the Check your email screen shows. A wrong password gives the usual "Incorrect email or password", reveals nothing about verification and sends no code.
- Sign up with the email of an unverified user replaces it: the user takes the new password, earlier codes stop working, a new code is sent and the Check your email screen shows. Only the code screen of whoever set the current password can verify; an earlier sign-up's screen fails, even with the newest code.
- Sign up with the email of a verified user still says "An account already exists with this email".
- Sign up, log in and resend succeed even if the email cannot be sent: the code screen shows, no send error is shown (the person can resend), and the failure is only logged, without the recipient.
- A code submitted for an already verified user is answered like an incorrect code.
- Users created before this feature count as verified and log in as before.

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
| Wrong code (under the six boxes, all boxes marked invalid) | Incorrect code |
| Code expired or burnt by 5 wrong attempts (under the boxes) | This code has expired, send a new one |
| Throttled | Too many attempts, try again later |
| Session expired (30 days unused) | Your session has expired, please log in again |

On the Check your email screen, "Too many attempts, try again later" and "Something went wrong, try again later" (network error on verify or resend, screen stays) reuse the banner.

Placement: field errors show under their field with an error border; every other error (incorrect credentials, throttled, session expired, unexpected failure, email taken, server-rejected sign up) shows in an error banner with an icon above the submit button. All are announced to screen readers.

## Throttling

5 failed log ins for one email within 15 minutes block that email for 15 minutes, even with the right password. Sign up is limited to 10 per IP address per hour. At most 5 code sends per email per hour, across sign up, log in and resend (the 6th shows "Too many attempts, try again later" and sends nothing). Resend has a 60 second cooldown. 5 wrong attempts burn a code.

## Accessibility and UX

Labelled fields, keyboard submit (Enter / Done), a disabled submit button announced as disabled (design-system disabled state), errors announced to screen readers, password masked by default, password-manager autofill, while a request runs the submit button (Log in, Sign up, Log out) keeps its label, shows an inline spinner and is disabled and busy.

Also: WCAG AA contrast in light and dark, visible teal focus ring, interactive targets of at least 44 pt / 48 dp / 44 px.

## Out of scope

Password reset or change, SSO or social log in, MFA, roles and permissions, profile management, user deletion, log out from all devices, analytics.

## Known risks

- A stolen session stays valid until it expires (30 days without use) or its device logs out; a log out whose server call failed leaves that session valid server-side until it expires.
- Code send and attempt counters live in memory per API instance and reset on restart; revisit when the API runs on several instances. Sign up still discloses that a verified email exists.
