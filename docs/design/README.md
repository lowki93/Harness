# Design system

The cross-platform design system of the web, iOS and Android apps: tokens, components, conventions and the editable mockup sources. Decision and rationale: [ADR-0019](../tech/adr/0019-cross-platform-design-system.md). Terms: [glossary](../ubiquitous-language/README.md).

## Sources

| What | Where |
|---|---|
| Reference mockup canvas | https://claude.ai/artifact/JCN2fvfmbcPzXh4cfnVVHs |
| Canvas sources | [mockups/](mockups/): `canvas.json` (artboard index and layout) + one `.dc.html` per artboard (136 files) |
| Icon master | [icon.svg](icon.svg): dark-tile `H_` monogram, 1024 viewBox, shapes only (no font) |

To change the design, edit the files in `mockups/`, then republish them to the canvas as the canvas's `project/` files (Artifact tool, same URL). Commit the sources with the change.

## Design tokens

Colours (WCAG AA verified, see Contrast):

| Token | Dark | Light |
|---|---|---|
| background | `#0E1211` | `#F5F8F7` |
| surface | `#161C1A` | `#FFFFFF` |
| field | `#1B2220` | `#FFFFFF` |
| border | `#26302D` | `#D5DEDB` |
| border-field | `#5E716B` | `#7A8C87` |
| text | `#E6F2EE` | `#0F1A17` |
| text-secondary | `#9DB3AC` | `#4A5E58` |
| text-muted | `#7E948E` | `#5F716C` |
| accent | `#5DCAA5` | `#0F6E56` |
| on-accent | `#04342C` | `#FFFFFF` |
| danger | `#F28B82` | `#B3261E` |
| danger-bg | `#2A1716` | `#FCEBEA` |
| danger-border | `#5C2B28` | `#F2B8B5` |
| scrim | `rgba(0,0,0,0.6)` | `rgba(15,26,23,0.4)` |
| tab-indicator | `#1F3A32` | `#D3EDE5` |
| unread-bg | `#12201C` | `#EAF4F1` |
| badge | `#F2B8B5` | `#B3261E` |
| on-badge | `#601410` | `#FFFFFF` |
| switch-thumb | `#FFFFFF` | `#FFFFFF` |

`tab-indicator` is the selected-tab fill (Android navigation bar indicator; the iOS tab bar pill is `accent` at 16% dark / 12% light over the system bar material). `unread-bg` tints an unread row on Android. `badge` / `on-badge` are the unread-count badge on the iOS and Android Notifications tab (the system red is not used: white on it is only 3.4:1); web shows its count in `accent` / `on-accent`. The unread dot is `accent`. The switch off state uses `border-field` (track on web, outline and thumb on Android); the web thumb is `switch-thumb`, white in both schemes; iOS keeps the native `Toggle`, tinted `accent`.

Type (system sans and system mono only, no downloaded fonts):

| Style | Size / weight | Use |
|---|---|---|
| Title | 28 / 600 | Screen title |
| Headline | 17 / 600 | Card and section heading |
| Body | 16 / regular | Text, field values, buttons |
| Label | 13 / regular | Field labels, hints, errors, links |
| Mono | 15 / regular, system mono | Email, details, status |
| Code | 24 / regular, system mono | Verification code digits (CodeField) |
| Caption | 12 / 600 | Count badge on web, "New" chip on web |
| Tab | 15 / 600 | Web TopNavigation tab labels |

Native system bars and badges draw their own type and are not tokens: iOS `TabView` labels (10 / 600) and `badgeValue`, Android `NavigationBar` labels (12 / 600) and `BadgedBox` count (11 / 700).

Spacing, radius, sizes:

| Token | Value |
|---|---|
| Spacing scale | 4 · 8 · 12 · 16 · 24 · 32 |
| Radius | sm 8 · md 12 · lg 20 (controls and small monogram sm, cards md, large monogram lg) |
| Field height | 48 |
| Switch | web track `md` 40 × `xs` 20 and thumb `xxs` 16 inside a 44 × 44 target; Android 52 × 32 inside a 56-high row; iOS native 51 × 31 inside a 52-high row; the whole row or cell is the target |
| Size scale | 8 · 16 · 20 · 32 · 40 · 44 · 48 · 52 · 56 · 88, named `xxxs…xxxxl` on every platform; 56 is the ProfileCard avatar, 88 the Profile avatar (every platform) and the large monogram |
| System-drawn sizes | Drawn by the native bars, not tokens, never hard-coded in app code: iOS `TabView` (tab 54 high, badge 16 to 18 high); Android M3 `NavigationBar` (80 dp bar, 64 × 32 indicator) and `BadgedBox` badge |
| Code box (CodeField) | 48 wide × 56 high; the 56 is the `codeBox` size |
| Button height (primary and secondary) | 52 |
| Minimum target | 44 pt (iOS) · 48 dp (Android) · 44 px (web) |
| Focus ring | 2 px accent, 2 px offset, on every interactive element (exception: CodeField on web and iOS, whose focus cue is its active box, none when full, no group ring; Android keeps the last box active when full) |
| Web token names | Numeric groups are value-only scales, no component names: `--space-xxs…xl` (4–32), `--size-xxxs…xxxxxl` (8, 16, 20, 32, 40, 44, 48, 52, 56, 88, 400; 400 is the card and dialog max width, web only), `--size-code-box` (56, the CodeField box height, a named size outside the value-only scale; iOS `Size.codeBox`, Android `Size.CodeBox`), `--radius-sm/md/lg` (8, 12, 20), `--stroke-xs/sm/md` (1, 1.5, 2), `--opacity-sm/md/lg` (0.4, 0.5, 0.85). Colours and type stay role-named. |

Monogram (`H_`, mono 600, accent):

| Use | Form |
|---|---|
| In-app (brand header 40, startup 88) | Outlined tile on the screen background |
| App icon (iOS, Android), web favicon | Filled dark tile ([icon.svg](icon.svg)), full-bleed square, the OS masks the corners |

## Components

| Component | Variants / states | Platforms |
|---|---|---|
| Monogram | sizes 40 / 88 | all |
| BrandHeader | Monogram + title (+ subtitle); shown only on the root screens (Log in, Signed in), never on a pushed screen | all |
| Back bar | a pushed screen's top row: Back at the start and the screen title (Headline 17 / 600) centred on the same line, the title a heading; iOS: the native navigation bar (inline title, native back, hidden while a form is submitting); Android: `BackBar` (Back text button, 48 dp target; the system back does the same); web: `PageBar` ("‹ Back" link, 44 px target). A pushed form has no Cancel button: Back leaves it, and leaving the email-change code screen cancels the pending change | all |
| TextField | default, focused, filled, error, disabled | all |
| SelectField | TextField variant for one choice from a list: label, a control showing a prompt option ("Choose a sport") until a value is picked, then the chosen label; same states as TextField (default, focused, filled, error with `danger` border and error text below, disabled); web: native `select`, iOS: menu `Picker`, Android: M3 exposed dropdown; used for Sport on Add activity | all |
| TextAreaField | TextField variant for multi-line text: label, a 3-row control that does not resize, same states as TextField; the label carries "(optional)" when the field is; used for Description on Add activity | all |
| PasswordField | TextField + show/hide eye button ("Show password" / "Hide password"), masked by default | all |
| CodeField | six 48×56 boxes, one digit each, `code` style (mono 24), no visible label; states default, active (accent border and caret), filled, error (all six danger-bordered), disabled; one hidden real input named "Verification code" with one-time-code autofill, paste of the whole code and backspace to the previous box; boxes hidden from assistive tech; web: row centred in the field, focus cue = active box, none when full, no group ring; iOS: same focus cue (active box, none when full, no group ring), row sized by the caller; Android: boxes spread across the field width, the last box stays active when full | all |
| FieldError | message under a field, field marked invalid | all |
| FieldHint | helper text under a field (password: "8 to 128 characters") | all |
| ErrorBanner | form-level error, announced (alert / polite live region); an optional action sits at the end of the banner, as Retry does on the Activities list (outlined button in `danger-border`, `danger` text, transparent fill, at least 44 high; busy while the retry runs) | all |
| PrimaryButton | default, pressed, disabled, loading (label kept, spinner, disabled) | all |
| SecondaryButton | default, pressed, disabled (e.g. Log out) | all |
| DangerButton | `danger` variant of the button, for destructive actions (e.g. the Delete account submit and its entry in Sign-in & security, Log out of all other devices); built from danger, danger-bg and danger-border tokens; states default, pressed, disabled, loading; see [ADR-0025](../tech/adr/0025-user-deletion.md) | all |
| TextLinkButton | `accent-link` and `danger-link` variants of the button (web `data-variant="accent-link"` / `"danger-link"`, iOS `.accentLink` / `.dangerLink`, Android `HarnessButtonVariant.AccentLink` / `DangerLink`): a text link for a secondary action, in `accent` (e.g. "Change photo") or in `danger` for a destructive one (e.g. "Remove photo", which a confirm dialog guards, a device's "Log out" on Devices, which has none); Body 16 / 600, no border, no background, same horizontal padding as the button so link labels line up, target at least 44 pt · 48 dp · 44 px, focus ring; states default, pressed (opacity `--opacity-lg`), disabled (opacity `--opacity-md`) | all |
| AuthSwitchLink | "No account yet? Sign up" / "Already have an account? Log in" | all |
| Avatar | circular photo crop (centre-cropped, never stretched) at 40 (header, lists), 56 (ProfileCard) and 88 (Profile, every platform); on Profile the photo actions are the Change photo and Remove photo links: below the centred avatar on every platform (side by side on web and iOS, stacked on Android), with the photo hint and status centred under them; no photo → initials on `field`, accent text (600) and a 2 px accent ring; initials rule: first letters of the first two words of the full name, else the first letter of the username, else the first letter of the email, uppercased; accessible label "Profile photo" (the image role; initials are not read separately); states default, uploading (photo dimmed to `--opacity-md`, Spinner centred, "Uploading photo…" announced politely), photo failed to load (falls back to initials); as an action ("Change photo", "Remove photo") the target is at least 44 pt (iOS) · 48 dp (Android) · 44 px (web) | all |
| ProfileCard | surface card (md radius) for the Signed-in screen: Avatar 56 on the left, then full name (Headline, only when set), @username (Label, text-secondary, only when set) and email (Mono); falls back to the email alone, so a user with no profile sees the avatar initials and the email | all |
| InfoCard | surface card, e.g. "Signed in as" + email | all |
| Spinner | indeterminate, accent; for in-place actions only (button loading, uploads), not for loading a screen | all |
| Placeholder | static block in `border` colour, shape `bar` (radius sm), `circle`, `tile` (the notification icon tile radius of each client) or `pill` (fully rounded, for switch tracks), no animation, hidden from assistive tech; the caller sizes it from tokens and the enclosing block carries one label; the ProfileCard loading variant (circle and two bars, "Loading profile") is built from it | all |
| NotificationRowPlaceholder | loading stand-in for NotificationRow built from Placeholder (icon tile, title bar, body bar, short time bar); the Notifications list shows 3, one label "Loading notifications" | all |
| ActivityRowPlaceholder | loading stand-in for ActivityRow built from Placeholder (icon tile 40, name bar, meta bar, figures bar); the Activities list shows 4, one label "Loading activities" | all |
| Startup | Monogram + Spinner on the background | native |
| ApiStatus | footer status text | web only |
| TopNavigation | web header with the brand at the start and the three page tabs Activities, Notifications and Settings, always visible at every width (no menu); each tab is a link with an icon and a Tab label (15 / 600), at least 44 px high; current tab: `aria-current="page"`, `text` colour and a 2 px `accent` underline, the other `text-secondary`; the Notifications tab carries the unread count; the Settings tab shows the Avatar (`xs` 20, profile photo or initials) before the label; the nav is named "Main"; signed in, the app lands on Notifications. Replaces the BrandHeader on the signed-in pages | web only |
| MoreMenu | compact "⋯" (web, iOS) or "⋮" (Android) button that opens a menu of rare or destructive actions, so they do not take a large button; the button is 44 × 44 (web, iOS) or 48 dp (Android), named "More actions", with `aria-haspopup="menu"` and `aria-expanded` on web; web: popup `role="menu"` under the button, items `role="menuitem"` at least 44 px high, destructive items in `danger`; iOS: native pull-down menu; Android: M3 dropdown menu; used for "Disconnect" on the Activities page | all |
| TabBar | three tabs, Activities, Notifications then Settings, opening on Settings; the Activities tab is designed, built in the mobile phase ([ADR-0037](../tech/adr/0037-strava-integration.md) D37); each tab has an icon and a label and is named by its label, the Notifications tab "Notifications, N unread" when N > 0; the selected tab is announced as selected. iOS: the native floating tab bar (`TabView`, SwiftRouting `TabRouter`), selected pill `accent` at 16% / 12%, labels 10 / 600 (system), tab at least 44 pt (54 high, system); Android: Material 3 navigation bar (80 dp high, `surface`, system), 64 × 32 `tab-indicator` pill around the selected icon (system size), labels 12 / 600 (system), tab at least 48 dp. The Settings tab icon is the Avatar (`xs` 20) in place of a glyph (ring `accent` selected, `text-muted` otherwise), rebuilt when the profile photo changes | iOS, Android |
| Badge | unread count on the Notifications tab; iOS and Android: pill with `badge` fill and `on-badge` count (system-drawn: 12 / 600 on iOS, 11 / 700 on Android), at least 16 high; web: `accent` pill with `on-accent` count (Caption 12 / 600, 20 high = `xs`); hidden at 0, "99+" above 99; decorative, the count is read through the tab's accessible name ("Notifications, 2 unread"); native badge: iOS `badgeValue`, Android `BadgedBox` | all |
| UnreadDot | 8 dot in `accent` before the notification's title on mobile (Android after the time) marking an unread notification; accessible name "Unread" (the row reads "Unread, " first), never colour alone; web marks a new notification with a "New" chip (Caption 12 / 600, `accent` text and border) and an `accent` card border instead | all |
| NotificationRow | one notification: icon tile (`md` 40; `accent` sign-in glyph, `danger` logged-out glyph, decorative), title Headline 17 / 600, body Label 13 in `text-secondary`, time Label 13 in `text-muted`; mobile rows are separated by `border` inside a `surface` card (iOS) or a full-width list (Android, unread rows on `unread-bg`), web rows are separate `surface` cards; the row reads as one element ("New sign-in, Chrome on macOS signed in to your account, 14:02", prefixed "Unread" when new); not interactive in v1, no target; a footer "Showing your 50 most recent notifications." (Label, `text-muted`) closes the list | all |
| ActivityRow | one Strava activity: icon tile (`md` 40, decorative), name Headline 17 / 600, meta Label 13 in `text-secondary` ("Weight Training · Dec 13, 2026, 18:00": the sport spaced from its camel case, the start in the User's local time on a 24-hour clock), figures in mono ("8.42 km · 0:44:10": km with two decimals, then h:mm:ss); name and sport are text, never markup; web rows are separate `surface` cards, mobile follows the NotificationRow list; not interactive in v1 | all |
| EmptyState | no notifications: bell glyph (40, `text-muted`), "No notifications yet" Headline 17 / 600 and one Label line in `text-secondary`, centred (mobile on the screen, web inside a `surface` card); no action | all |
| SwitchRow | a labelled on/off control for the notification matrix, saved at once on a flip and reverted with an ErrorBanner on failure; role `switch` with `aria-checked` / the native toggle trait, named by its type and channel (iOS and Android: "New sign-in, Email"; web: "New sign-in by email"); on: `accent` track, thumb `on-accent`; off: `border-field` track (web) or outline (Android) with a white (web) or `border-field` (Android) thumb; iOS: native `Toggle` tinted `accent`; states default, pressed, disabled (opacity `--opacity-md`), focus ring on web and Android; web lays the matrix as a table (rows the two notification types, columns Email and Push, each cell a 44 px switch), mobile as one grouped card per type with an Email and a Push row (min 52 high iOS, 56 dp Android) | all |
| PushNote | iOS only: info card at the end of Notification settings ("Push notifications are sent to your Android devices. This iPhone shows them here, in the Notifications tab."), `surface` card, info glyph and Label in `text-secondary`, no action; web shows the same sentence as plain Label text | iOS, web |
| PermissionCard | Android, first visit to Notifications: `surface` card (md radius) with Headline "Get alerts on this phone", one Label line and two actions, "Not now" (accent text link) and "Allow" (accent button, `on-accent`), both at least 48 dp; "Not now" is remembered and not asked again | Android |
| BlockedBanner | Android, Notification settings, when the system notification permission is off: `danger-bg` card with `danger-border`, a heading in `danger` ("Notifications are blocked on this phone"), a Label in `text`, and a "Open system settings" `danger` text link at least 48 dp; announced politely (`role="status"`); the push switches stay editable | Android |

Primary, secondary, danger, accent-link and danger-link are named variants of the native control, not separate components.

Notifications screens: web signed in lands on Notifications and has a TopNavigation; iOS and Android show a TabBar (Activities, Notifications, Settings) opening on Settings, with the Settings screen unchanged apart from a "Notifications" row (secondary button, 52 high) opening Notification settings, a pushed screen with Back and the title like any other. Mockups: `Notifications*`, `NotificationSettings*`, `SignedIn*` (iOS), `Activities*` and `AddActivity*` (iOS, the Activities tab and its pushed Add activity screen), `Android*` (Android, including `AndroidActivities*` and `AndroidAddActivity*`), `Web*Notification*` and `WebSettings*` (web), each in dark and light, with the empty list, the Android permission card and the blocked banner.

## Conventions per platform

| Platform | Variants and theme | Tokens in |
|---|---|---|
| iOS | `ButtonStyle` / `TextFieldStyle` (`.buttonStyle(.primary)`, `.secondary`, `.danger`, `.accentLink`, `.dangerLink`); colour sets Any/Dark read through generated symbols | `apps/ios/Harness/Resources/Assets.xcassets` (colour sets, `AccentColor`, `AppIcon`), tokens in `Design/Tokens` (numeric tokens `Spacing`, `Size`, `Radius`, `Stroke`, `Opacity` are value-only t-shirt scales used in dot syntax, monogram glyph fonts in Typography), styles in `Design/Style/{Button,TextField}`, components in `Design/Components/{Brand,Field,Feedback,Content}` |
| Android | `HarnessTheme` mapping tokens onto Material 3 roles, follows the system; `HarnessButtonDefaults` + `HarnessButton(variant, loading)` wrapping `Button` / `OutlinedButton` | `app/design/{tokens,theme,style,components}` (tokens, value-only `Spacing` / `Size` / `Radius` / `Stroke` / `Opacity` scales, secondary button 52 dp transparent with a border-field outline, `HarnessTheme`, button / focus / textfield / card styles, components by `brand`, `field`, `feedback`, `content`, `control`, the last matching web's `control/`), icon in `res/` |
| Web | native `<button data-variant="primary\|secondary\|danger\|accent-link\|danger-link">` styled from CSS variables; dark/light via `prefers-color-scheme` | `apps/web/src/styles` (`tokens`, `button`, `field`, `card`, `feedback`, `layout` `.css`), components in `src/components/{brand,control,field,feedback,content}`, favicon in `public/` |

Screens only compose components and never hard-code a colour or size.

## Rules

| Rule | Detail |
|---|---|
| Token sync | Tokens are mirrored by hand on each platform (ADR-0019, D23). Change this README and the mockup first, then the three places. Add a generator if they drift. |
| Contrast | WCAG AA in light and dark: text 4.5:1, large text and UI boundaries 3:1. Verified pairs: text, text-secondary, text-muted on background / surface; on-accent on accent; danger on danger-bg; danger on background and on surface (danger-link: light 6.12:1 and 6.54:1, dark 7.90:1 and 7.23:1); border-field on field and background; accent on background and surface (accent-link: light 5.81:1 and 6.20:1, dark 9.39:1 and 8.61:1); CodeField box borders (accent and danger on field) and `code` text on field. Notifications pairs (light and dark; ratios are light / dark): accent on `tab-indicator` 5.03 / 6.12 and on the iOS pill 5.22 / 5.56, text on `tab-indicator` 14.41 / 10.70, text-secondary on `tab-indicator` 5.61 / 5.54; text on the iOS bar material 17.79 / 13.49 (bar approximated by an opaque fill); text-secondary on surface 6.92 / 7.80 (Android bar and web header); on-badge on `badge` 6.54 / 7.66 (non-text: `badge` on surface 6.54 / 10.12); on-accent on accent 6.20 / 6.82 (web badge and web switch thumb on); the unread dot, accent on surface 6.20 / 8.61 and on `unread-bg` 5.53 / 8.37 (3:1 needed); text 15.85 / 14.65, text-secondary 6.17 / 7.59 and text-muted 4.60 / 5.21 on `unread-bg`; text-muted on surface 5.17 / 5.36; `border-field` on surface 3.54 / 3.33 and on background 3.31 / 3.64 (off switch, 3:1 needed); white thumb on `border-field` 3.54 / 5.18; text 15.43 / 14.85 on `danger-bg` (BlockedBanner body). Exception: the iOS native `Toggle` is drawn by the system (off track, and the white thumb on the dark `accent` track at 2.01:1), so its colours are not tokens and are below 3:1; its state is carried by the thumb position and the toggle value read by VoiceOver, not by colour alone. A new pair must be checked before use. |
| Loading states | A screen that loads remote content shows a static Placeholder shaped like its content (no shimmer, no animation) with one accessible label, not a spinner; spinners stay for in-place actions. Existing spinners migrate when their screen is next touched (ADR-0036). |
| Verification | Each redesign PR attaches light and dark screenshots of the screens it changes (D24). No UI or snapshot test infrastructure; behaviour stays in web page tests and native ViewModel tests. |
