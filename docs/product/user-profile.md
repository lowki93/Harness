# User profile: username, full name and profile photo

Available on web, iOS and Android, backed by the API; staging and local dev only. Decisions: [ADR-0029](../tech/adr/0029-user-profile.md), live updates [ADR-0030](../tech/adr/0030-live-profile-updates-over-sse.md). Part of the Users features, see [users-login-logout.md](users-login-logout.md). Only the User sees their own profile for now; the username prepares a friend system (search by username, never by email).

## Fields

| Field | Rules |
|---|---|
| Username | Optional, unique. Saved lowercase whatever is typed. 3 to 20 characters from a-z, 0-9, `-`, `_`. Changeable and clearable at any time, no limit on changes. |
| Full name | Optional, not unique. Free text (accents, spaces, any script), trimmed, 1 to 50 characters. Empty or only spaces clears it. |
| Profile photo | Optional. JPEG, PNG or WebP, at most 5 MB. Shown cropped to a circle. |

Reserved usernames (any case): admin, administrator, root, system, support, help, security, staff, moderator, official, harness, api, www, me, null, undefined. They are refused with the same message as a taken username.

Sign-up is unchanged (email and password only); a new User starts with no username, full name or photo.

## Signed-in screen

A header card shows the profile photo, full name, @username and email, then "Edit profile" is the first button, above Sign-in & security and Log out. With no profile at all the card shows initials from the email and the email. Without a photo the initials come from the full name, else the username, else the email. A profile change made on another device or tab shows here live, see Live updates.

Until the profile has arrived after sign-in, the card shows a static loading placeholder instead of the name and @username: an avatar circle and grey bars, with the email already shown. No shimmer. Screen readers hear "Loading profile". The Profile screen keeps its spinner.

## Profile screen

Opened by "Edit profile". Shows the current photo or initials, and username and full name prefilled.

- Username and full name are one form with one Save button. Save is disabled until something changed. Validation timing follows [ADR-0020](../tech/adr/0020-auth-form-validation-timing-and-button-gating.md). If one field is invalid, neither is saved and each invalid field shows its own error. No password is asked and no email is sent.
- "Change photo" opens the platform picker and uploads at once. HEIC photos on iOS and Android 9+ are converted to JPEG first; on Android 8 a HEIC photo gets the photo-limits message. While uploading, a loading indicator shows on the avatar and the photo actions are unavailable. The avatar changes only once the upload is confirmed; the old file is then deleted.
- If the upload fails, the previous avatar stays, a message is shown and the User can retry.
- A file over 5 MB or of another type shows a message explaining the limit; the avatar is unchanged.
- "Remove photo" asks "Remove photo?"; confirming deletes the file and shows initials, cancelling changes nothing.
- The photo is served from an unguessable public URL: anyone with the link can see it.
- User deletion deletes the photo too. If the storage delete fails, the User is still deleted and the failure is logged with ids only.

## Live updates

A profile change (username, full name or profile photo) made on one device or tab shows on all the User's other open web tabs and iOS and Android devices without a refresh, on the Signed-in screen and on the Profile screen. Dev and staging only.

- The Profile screen keeps what the User has typed and not saved; a live update does not overwrite it. If two devices save, the last save wins.
- Each client keeps one live connection while the User is signed in; the mobile apps keep it only while in the foreground. The current profile is sent when the connection opens, so a return to the foreground or a reconnect catches up by itself.
- With no connection the profile is reloaded when the screen is shown, as before. Nothing is shown to the User: no message, no focus move, no screen reader announcement (no aria-live).
- A lost connection reconnects by itself with a growing delay, and receives the current profile when it is back.
- The connection needs a valid User session and is closed when the session is revoked or expires, or the User is deleted.
- Email change and remote log out are not pushed. The Notifications unread count is the second live update (see [notifications.md](notifications.md), Live unread badge); how it shares this connection is decided in its technical design.

## Errors and messages (English)

| Case | Message |
|---|---|
| Username taken or reserved | That username's taken |
| Username too short, too long or bad characters | A rule error under the field |
| Full name over 50 characters | A rule error under the field |
| Photo too large or wrong type | A message stating the limit and accepted types |
| Upload failed | A message with a retry |
| More than 10 photo uploads in an hour | Too many attempts |

## Accessibility

The avatar has an accessible label ("Profile photo", or the initials read out when there is no photo). Upload start, success and failure are announced to screen readers. Every Profile control has a target of at least 44 pt / 48 dp / 44 px.

## Out of scope

Other Users seeing a profile, search and the friend system itself; production; in-app crop or edit tools; third-party avatars such as Gravatar; asking for a username or name at sign-up; a limit on username changes; push of email change or remote log out.
