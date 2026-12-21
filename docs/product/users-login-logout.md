# Users: sign up, log in, log out, edit email and password, reset password, delete

Available on web, iOS and Android, backed by the API. Decisions: [ADR-0029](../tech/adr/0029-user-profile.md) (user profile, see [user-profile.md](user-profile.md)), [ADR-0028](../tech/adr/0028-device-list-and-remote-log-out.md) (device list and remote log out), [ADR-0026](../tech/adr/0026-email-sending-via-mailjet-send-api-and-templates.md) (emails as Mailjet templates), [ADR-0025](../tech/adr/0025-user-deletion.md) (User deletion), [ADR-0024](../tech/adr/0024-password-reset-by-emailed-code.md) (password reset by emailed code), [ADR-0023](../tech/adr/0023-edit-email-and-password.md) (editing email and password), [ADR-0022](../tech/adr/0022-signup-email-verification-by-code.md) (email verification by code), [ADR-0020](../tech/adr/0020-auth-form-validation-timing-and-button-gating.md) (form validation timing), [ADR-0010](../tech/adr/0010-accounts-email-password-self-sign-up.md), [ADR-0014](../tech/adr/0014-auth-mechanism-and-contract.md) (routes: `POST /v1/auth/sign-up`, `POST /v1/auth/log-in`, `POST /v1/auth/log-out`, `GET /v1/users/me`), [ADR-0013](../tech/adr/0013-account-sessions-sliding-30-day-expiry.md), [ADR-0012](../tech/adr/0012-login-and-sign-up-throttling.md).

## Screens

- **Startup** (native only): while the session loads, the `H_` monogram with a small spinner.
- **Log in** (opening screen when signed out): brand header (monogram + "Harness"), labelled email and password fields, password with an eye icon button ("Show password" / "Hide password"), "Forgot password?" link right below the password field (target of at least 44 px / 44 pt / 48 dp), error banner, submit, footer "No account yet? Sign up".
- **Sign up**: brand header, email, password (hint "8 to 128 characters"), confirm password, submit, footer "Already have an account? Log in" (also on iOS). Success does not sign the person in: it shows the Check your email screen.
- **Check your email**: shown after sign up, and after a log in or a sign up that needs a code. "We sent a 6-digit code to" with the email, six single-digit boxes (one field named "Verification code" for screen readers, focus on the first box), hint "Valid for 15 minutes", error banner, Verify, "Resend code", footer "Wrong email? Back to log in". Digits fill the next box, backspace goes back one box, pasting or autofilling a 6-digit code fills all boxes. Verify is disabled until all six digits are present and never submits by itself. Resend code sends a new code and is disabled for 60 seconds, showing "Resend code in m:ss"; screen readers hear when the countdown starts and ends, not every second. "Back to log in" shows Log in and sends nothing. Leaving the screen any other way (web refresh, killing the app, going back) also lands on Log in. Mockups: `docs/design/mockups/CheckEmail*.dc.html` (light and dark).
- **Signed-in screen**: from [notifications](notifications.md) on, this is the Settings tab on mobile and web, with an added Notifications row between Sign-in & security and Log out; web lands on Notifications after sign-in, mobile opens on Settings. Brand header, a profile card (profile photo or initials, full name, @username and the email in monospace; parts not set are left out, the email always shows, see [user-profile.md](user-profile.md)), a status line ("Password changed" or "Email changed") after a successful change, and secondary (outlined) buttons Edit profile (first), Sign-in & security and Log out. There is no Delete account or Devices on this screen; they live in Sign-in & security.
- **Sign-in & security**: opened by "Sign-in & security" on the signed-in screen; Back returns to the signed-in screen. It holds the secondary buttons Change email, Change password, Devices and, on the web, Passkeys (in this order; Passkeys opens the Passkeys page, see [two-factor-passkeys.md](two-factor-passkeys.md)), and at the bottom, separated from them, a danger button "Delete account".
- **Change password**: current password, new password (hint "8 to 128 characters"), confirm new password, error banner, submit; Back returns to Sign-in & security. Validation timing as sign-up ([ADR-0020](../tech/adr/0020-auth-form-validation-timing-and-button-gating.md)).
- **Change email**: new email, current password, error banner, submit; Back returns to Sign-in & security. Submit opens the Check your email screen for the new address (same screen and rules as sign-up verification); the old email stays shown and valid until the code is confirmed. A right code returns to the signed-in screen with the new email and "Email changed".
- **Delete account**: opened by the "Delete account" danger button at the bottom of Sign-in & security. A warning that the deletion is permanent and cannot be undone, a "Current password" field, error banner, a danger "Delete account" button (disabled until the password field holds text); Back returns to Sign-in & security without any change.
- **Reset your password**: opened by "Forgot password?" on Log in, with the email typed there prefilled. Email field (log-in rules), error banner, "Send code" (disabled until the email is valid), "Back to log in". Send code always moves on to Choose a new password, whatever the email.
- **Choose a new password**: text saying a code was sent if an account exists for that email, the six-box code field (same behaviour as on Check your email), new password (hint "8 to 128 characters", eye icon "Show password" / "Hide password"), error banner, "Reset password" (disabled until the code has 6 digits and the password is 8 to 128 characters), "Resend code" with the 60 second countdown, "Back to log in". Success lands on the signed-in screen.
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

## Emails

Every email Harness sends is a Mailjet template ([ADR-0026](../tech/adr/0026-email-sending-via-mailjet-send-api-and-templates.md)): its subject, HTML part and text part are kept in the repository and pushed to Mailjet automatically on merge to main, so wording and layout changes are reviewed in PRs. The app only sends the variables. The emails share the web app's visual identity (light background, green accent, "H_" monogram).

| Email | Sent to | Variables |
|---|---|---|
| Sign-up code | the address being verified | code, validity in minutes, code link |
| Password reset code | the account's address | code, validity in minutes, code link |
| Email-change code | the new address | code, validity in minutes, code link |
| Password changed (notice) | the address in use | moment in UTC |
| Email changed (notice) | the old address | moment in UTC (never the new address) |
| Account deleted (notice) | the deleted address | moment in UTC |
| New sign-in (notification) | the account's address | Device label (or "Unknown device"), moment in UTC, link to the web Notifications page |
| Device logged out (notification) | the account's address | Device label, acting Device label (or "Unknown device"), moment in UTC, link to the web Notifications page |

The last two are the email channel of [notifications](notifications.md): they follow the user's email switches, while the three notices above are always sent.

- The moment reads "YYYY-MM-DD HH:MM UTC". Each email carries the same information in its HTML and text parts, English only.
- The sender address comes from configuration, not from the templates; so does the sender name, else "Harness".
- A send failure never blocks a flow, never shows an error and never delays the request; it is only logged, without the recipient, the code or the variables.
- In development (only when `NODE_ENV=development`) nothing is sent: the template and its variables, code included, are written to the API console. Any other or unset `NODE_ENV` sends through Mailjet and the API refuses to start if a Mailjet setting is missing or invalid.
- Before a first deployment the owner can run an opt-in check that sends the eight templates to Mailjet in sandbox mode (nothing is delivered) and reports each result. It never runs in CI.

## Code link in emails

The three code emails (sign-up code, password reset code, email-change code) carry an **Open Harness** button under the boxed code, in brand green, followed by the line "Or type the code in Harness." The code stays visible and can always be typed by hand. The text part of each email holds the raw link. Copy is English only. Technical details (link shape, hosting, configuration) are not decided yet.

- **Opens the pending flow**: on the iOS app, the Android app or the web app, where the flow is pending, the link opens that flow's code screen (Check your email for sign-up, log-in of an unverified user and email change, Choose a new password for a reset) with the code filled in.
- **No auto-submit**: Verify (or Reset password) is never pressed by the link; the person submits it. The link carries no credential other than the code already in the email: no verification token, reset token or session.
- **Replaces typed text**: the code in the link replaces whatever the field holds. A code that is not exactly 6 digits is ignored: the screen opens empty if the flow is pending, else the notice below shows.
- **Same code rules**: the link adds no expiry or attempt rule. A wrong, expired, burnt or already used code shows the same message as a typed code when the person submits.
- **Same device only**: the link works where the flow is pending, in the same app or browser, without a relaunch in between. Otherwise (other device, relaunched app or browser, signed out for an email change, app not installed so the link opens on the web) the client lands where it goes today without a pending flow (Log in or the signed-in screen) with a notice: open this link on the device where you asked for the code, or type the code there. Exact notice wording is set at implementation. Cross-device use is out of scope for now.
- **Another flow pending**: a link for a different kind of flow leaves the pending flow untouched and shows the notice.
- **Web relay**: mail clients open the link in a new tab, which has no pending flow. If another Harness tab has a pending flow of the same kind, the new tab hands it the code, which fills it in, and the new tab says the code was sent to the other Harness tab and to switch back to it. The verification token stays in the pending tab's memory. If no such tab answers, the new tab shows the notice.
- **Environments**: staging and local development only. In staging, tapping the link on a phone with the release app installed opens the app, else the staging web app. In development nothing is sent: the link is written to the API console next to the code. Production is out of scope until a production domain exists.

## Email verification

- A person must prove they own their email before using the app. Sign up creates an unverified user, opens no session and emails a 6-digit code ([ADR-0022](../tech/adr/0022-signup-email-verification-by-code.md)). An unverified user never holds a session.
- The email is the sign-up code email (see Emails): it contains the code, says it is valid for 15 minutes and to ignore it if you did not sign up, and has an Open Harness button (see Code link in emails).
- A code is valid for 15 minutes. Only one code is active per user: sending a new one voids every earlier code. 5 wrong codes burn the code; a burnt or expired code answers "This code has expired, send a new one" until a new code is sent, even if the right code is typed.
- A correct code verifies the user for good and signs them in at once, like a log in.
- Log in of an unverified user with the right password opens no session: a new code is sent and the Check your email screen shows. A wrong password gives the usual "Incorrect email or password", reveals nothing about verification and sends no code.
- Sign up with the email of an unverified user replaces it: the user takes the new password, earlier codes stop working, a new code is sent and the Check your email screen shows. Only the code screen of whoever set the current password can verify; an earlier sign-up's screen fails, even with the newest code.
- Sign up with the email of a verified user still says "An account already exists with this email".
- Sign up, log in and resend succeed even if the email cannot be sent: the code screen shows, no send error is shown (the person can resend), and the failure is only logged, without the recipient.
- A code submitted for an already verified user is answered like an incorrect code.
- Users created before this feature count as verified and log in as before.

## Password reset

A signed-out user who forgot their password sets a new one by proving control of their email, and is then signed in ([ADR-0024](../tech/adr/0024-password-reset-by-emailed-code.md)), unless they have two-factor authentication: then the reset does not sign them in and they log in with a second factor ([two-factor-passkeys.md](two-factor-passkeys.md), [ADR-0039](../tech/adr/0039-passkey-as-an-opt-in-second-factor.md)). The reset uses a Verification code, typed or prefilled by the Code link, never reset by a link alone.

- Entry: "Forgot password?" on Log in, then the email, then the code with a new password on one screen. Back to log in on both screens drops the pending reset and sends nothing.
- No account disclosure: Send code always shows Choose a new password, and the screen only says a code was sent if an account exists. A code is emailed only when the user exists; an unknown email sends nothing and looks the same to the person.
- The code is the Verification code: 6 digits, valid 15 minutes, 5 wrong attempts burn it, one active code per user (a reset request voids any earlier code, a pending sign-up code included). Resend has a 60 second countdown; the 5 sends per address per hour cap is shared with sign-up, log-in and email-change sends. The same password as before is allowed.
- A correct code and a valid password change the password and sign the person in on this device (not for a User with 2FA: no session is created, every session ends and they log in again). Every other session of the user ends (those devices land on Log in on their next request) and the password-changed notice email goes to the user's email; a send failure is only logged, without the recipient.
- A reset verifies an unverified user (no second code), clears the log-in lockout for that email so the new password works at once, and voids any pending email change.
- A wrong code shows "Incorrect code" and keeps the password; an expired or burnt code shows "This code has expired, send a new one"; the cap or a throttle shows "Too many attempts, try again later". An email failure is only logged and the person sees the normal flow.
- A web refresh, killing the app or going back drops the pending reset and lands on Log in.
- The password reset email has the Open Harness button (see Code link in emails): on the device where the reset was requested it opens Choose a new password with the code filled in; the new password is still typed and nothing is submitted.
- Mockups: none yet; the screens follow the Check your email and Change password designs.

## Editing email and password

Both need a signed-in user and the current password ([ADR-0023](../tech/adr/0023-edit-email-and-password.md)). A wrong current password shows "Incorrect password" under the field; 5 failures in 15 minutes for that user answer "Too many attempts, try again later".

- **Change password**: the new password follows the sign-up rules (8 to 128 characters, confirmation equal); a new password equal to the current one is allowed. On success every other session of the user ends and this device stays signed in; the other devices land on Log in with no message on their next request. The signed-in screen shows "Password changed" (announced to screen readers). A plain-text notice "Your Harness password was changed" goes to the user's email, with the time and an if-this-wasn't-you line.
- **Change email**: the new email equal to the current one shows "This is already your email"; one held by a verified user shows "An account already exists with this email". Otherwise a 6-digit code is emailed to the new address and the Check your email screen shows, with the sign-up code rules (15 minutes, 5 attempts, 60 second resend, 5 sends per email per hour, a new code voids the previous one). The old email stays the login until the code is confirmed.
- The right code replaces the email at once; the old email stops logging in, the new one works, every session stays valid, and the signed-in screen shows the new email with "Email changed" (announced to screen readers). A plain-text notice "Your Harness email was changed" goes to the old address.
- The email sent to the new address has the Open Harness button (see Code link in emails): on the signed-in device that started the change it opens the confirm screen with the code filled in and nothing submitted.
- Leaving the code screen, a web refresh, killing the app, an expired or burnt code, or starting another email change cancels the pending change; the old email keeps working. If another user verifies the target address before confirmation, confirming answers "An account already exists with this email" and nothing changes. If an unverified user holds it, that user is removed and the change wins.
- Notices are fire-and-forget: a send failure never blocks a change and is only logged, without the recipient.
- Network or server failures show the usual banner; an expired session returns to Log in with "Your session has expired, please log in again". Success signal: the new credentials log in and the old ones are rejected.

## User deletion

A signed-in user deletes their own User from the app, with no support step ([ADR-0025](../tech/adr/0025-user-deletion.md)). The UI says "Delete account"; in code, API and docs the feature is called User deletion.

- Flow: Sign-in & security, the Delete account button, then the Delete account screen, then the current password and the danger button. There is no extra confirmation dialog: the password is the confirmation.
- Immediate and permanent: the User and everything attached (sessions, verification codes, a pending email change, a pending password reset) are erased at once. No grace period, no restore. The email is free for a new sign up right away; the old email and password no longer log in, and any pending code stops working.
- On this device: local state is cleared like Log out (web cookie and stored email, iOS Keychain, Android secure storage) and Log in shows "Your account was deleted."
- On other devices: they land on Log in silently, with local state cleared, on their next request to the server.
- Notice: the account-deleted email goes to the deleted address, with the UTC time and an if-this-wasn't-you line. Fire-and-forget: a send failure is only logged, without the recipient, and never changes the outcome.
- Password check as for Change email and Change password: a wrong current password shows "Incorrect password" under the field and deletes nothing; 5 failures in 15 minutes for that user (counter shared with those two forms) show "Too many attempts, try again later".
- Failures: a network or server error shows the usual banner, the person stays on the screen and signed in, and the User still exists. An expired or invalid session returns to Log in with "Your session has expired, please log in again", like every other form.
- While the request runs the button shows a spinner and is disabled and busy, so one tap sends one request.
- Observability: the API logs `user_deleted` with the user id only, never the email, password or token.
- Success signal: a deleted user can no longer log in, their other devices land on Log in, and `user_deleted` is logged.

## Devices

A signed-in User sees where they are signed in and ends other devices ([ADR-0028](../tech/adr/0028-device-list-and-remote-log-out.md)). Same on web, iOS and Android.

- Entry: the secondary "Devices" button on Sign-in & security, after Change password and above the separated Delete account, opens the Devices screen. Back returns to Sign-in & security.
- The list shows every non-expired User session of the User, never another User's. This device comes first with a "This device" badge and no button; the others follow by last activity, most recent first.
- Each row shows the label ("Chrome on macOS", "Harness app on iPhone"), "Signed in {date}" and "Last active {date}", or "Active today" when the last use is today (day precision, because last use is written at most once a day). The label comes from the User-Agent sent when the User session was opened. No IP address or location is stored or shown.
- Sessions opened before this feature show "Unknown device".
- "Log out" on another device's row is a danger link (red text link, like Remove photo) and ends that User session at once: no password, no dialog; the row disappears and the status "Logged out {device}." shows.
- "Log out of all other devices" is a danger button shown only when at least one other device exists. It opens a dialog "Log out of all other devices?" with "You'll stay logged in on this device. The others will need to log in again." and Cancel / Log out. Cancel changes nothing; Log out ends every other User session, no password. This device stays signed in and the status "Logged out of all other devices." shows.
- This device is logged out with the existing Log out button, unchanged.
- A logged-out device lands on Log in with no message and local state cleared at its next request, as after a password change. There is no instant push revocation and no email is sent.
- Logging out a session that is already gone, unknown or another User's answers success and the list refreshes; nothing leaks about other Users.
- Failures: a network or server error shows the usual banner and keeps the list; an expired session returns to Log in with "Your session has expired, please log in again".
- Observability: `user_session_revoked` (User id, session id) and `other_user_sessions_revoked` (User id, count); never the email, token or User-Agent.
- Accessibility: targets of at least 44 pt / 48 dp / 44 px; rows, the "This device" marker, banners and results announced to screen readers; iOS and Android texts in English and French; the UI says "Log out", never "Sign out".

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
| Code expired or burnt by 5 wrong attempts, verification or password reset (under the boxes) | This code has expired, send a new one |
| Throttled | Too many attempts, try again later |
| Session expired (30 days unused) | Your session has expired, please log in again |
| Wrong current password on Change email or Change password (under the field) | Incorrect password |
| New email equals the current one (under the field) | This is already your email |
| Wrong current password on Delete account (under the field) | Incorrect password |
| Too many wrong current passwords on Delete account (banner) | Too many attempts, try again later |
| Network or server failure on Delete account (banner, stays signed in) | Something went wrong, try again later |
| User deleted (shown on Log in) | Your account was deleted. |
| Password changed (status on the signed-in screen) | Password changed |
| Email changed (status on the signed-in screen) | Email changed |
| Devices screen title, button and badge | Devices; This device |
| Device row | Signed in {date}; Last active {date}; Active today; Log out |
| Devices screen hint | Where you're logged in. Log out any device you don't recognise. |
| Devices screen loading text | Loading devices |
| Devices screen back link | Back |
| Device without a recorded User-Agent | Unknown device |
| Bulk log out button and dialog | Log out of all other devices; Log out of all other devices? / You'll stay logged in on this device. The others will need to log in again. / Cancel / Log out |
| One device logged out (status on the Devices screen) | Logged out {device}. ({device} is the row label, "Unknown device" when none) |
| Other devices logged out (status on the Devices screen) | Logged out of all other devices. |

On the Check your email and Choose a new password screens, "Too many attempts, try again later" and "Something went wrong, try again later" (network error on verify or resend, screen stays) reuse the banner.

Placement: field errors show under their field with an error border; every other error (incorrect credentials, throttled, session expired, unexpected failure, email taken, server-rejected sign up) shows in an error banner with an icon above the submit button. "Incorrect password" and "This is already your email" show under their field; "Password changed" and "Email changed" are statuses, not errors. All are announced to screen readers.

## Throttling

5 failed log ins for one email within 15 minutes block that email for 15 minutes, even with the right password. Sign up is limited to 10 per IP address per hour. At most 5 code sends per email per hour, across sign up, log in, password reset and resend (the 6th shows "Too many attempts, try again later" and sends nothing). Resend has a 60 second cooldown. 5 wrong attempts burn a code.

## Accessibility and UX

Labelled fields, keyboard submit (Enter / Done), a disabled submit button announced as disabled (design-system disabled state), errors announced to screen readers, password masked by default, password-manager autofill, while a request runs the submit button (Log in, Sign up, Log out, Delete account) keeps its label, shows an inline spinner and is disabled and busy.

Also: WCAG AA contrast in light and dark, visible teal focus ring (exception on web and iOS: the verification code field's focus cue is its active box, none when full, no group ring; Android keeps the last box active when full), interactive targets of at least 44 pt / 48 dp / 44 px.

## Out of scope

SSO or social log in, factors other than passkeys (the opt-in passkey second factor exists, see [two-factor-passkeys.md](two-factor-passkeys.md)), roles and permissions, analytics. Profile exists, see [user-profile.md](user-profile.md); out of scope for it: other Users seeing a profile, search and the friend system, production, crop tools, Gravatar. Devices exists, see Devices; out of scope for it: renaming a device, a history of ended sessions, a new-sign-in alert email, instant push revocation, storing or showing IP address or location, and asking the password to log out devices. User deletion exists, see User deletion; out of scope for it: data export before deletion, deletion by an admin or support, a leave-reason survey, a grace period, deactivation, soft delete or restore, and a confirmation dialog on top of the password. Email and password change and password reset exist, see Editing email and password and Password reset. Known limits of password reset: no reset links, SMS or second factor, no security questions, no recovery for a user who lost access to their email, no persistent or distributed throttles, no analytics.

## Known risks

- A stolen session stays valid until it expires (30 days without use), its device logs out, or the User logs it out from the Devices screen (the thief's device finds out at its next request); a log out whose server call failed leaves that session valid server-side until it expires.
- Code send and attempt counters live in memory per API instance and reset on restart; revisit when the API runs on several instances. Password reset counters live in memory like the others. Sign up and Change email still disclose that a verified email exists. Wrong-current-password counters for the edit forms are in memory like the others. After User deletion the in-memory throttle counters for the old email and user id survive until the API restarts (accepted limit of in-memory throttling, [ADR-0012](../tech/adr/0012-login-and-sign-up-throttling.md)).
