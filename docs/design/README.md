# Design system

The cross-platform design system of the web, iOS and Android apps: tokens, components, conventions and the editable mockup sources. Decision and rationale: [ADR-0019](../tech/adr/0019-cross-platform-design-system.md). Terms: [glossary](../ubiquitous-language/README.md).

## Sources

| What | Where |
|---|---|
| Reference mockup canvas | https://claude.ai/artifact/JCN2fvfmbcPzXh4cfnVVHs |
| Canvas sources | [mockups/](mockups/): `canvas.json` (artboard index and layout) + one `.dc.html` per artboard (27 files) |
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

Type (system sans and system mono only, no downloaded fonts):

| Style | Size / weight | Use |
|---|---|---|
| Title | 28 / 600 | Screen title |
| Headline | 17 / 600 | Card and section heading |
| Body | 16 / regular | Text, field values, buttons |
| Label | 13 / regular | Field labels, hints, errors, links |
| Mono | 15 / regular, system mono | Email, details, status |
| Code | 24 / regular, system mono | Verification code digits (CodeField) |

Spacing, radius, sizes:

| Token | Value |
|---|---|
| Spacing scale | 4 · 8 · 12 · 16 · 24 · 32 |
| Radius | sm 8 · md 12 · lg 20 (controls and small monogram sm, cards md, large monogram lg) |
| Field height | 48 |
| Size scale | 8 · 16 · 20 · 32 · 40 · 44 · 48 · 52 · 56 · 88, named `xxxs…xxxxl` on every platform; 56 is the ProfileCard avatar, 88 the Profile avatar (every platform) and the large monogram |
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
| PasswordField | TextField + show/hide eye button ("Show password" / "Hide password"), masked by default | all |
| CodeField | six 48×56 boxes, one digit each, `code` style (mono 24), no visible label; states default, active (accent border and caret), filled, error (all six danger-bordered), disabled; one hidden real input named "Verification code" with one-time-code autofill, paste of the whole code and backspace to the previous box; boxes hidden from assistive tech; web: row centred in the field, focus cue = active box, none when full, no group ring; iOS: same focus cue (active box, none when full, no group ring), row sized by the caller; Android: boxes spread across the field width, the last box stays active when full | all |
| FieldError | message under a field, field marked invalid | all |
| FieldHint | helper text under a field (password: "8 to 128 characters") | all |
| ErrorBanner | form-level error, announced (alert / polite live region) | all |
| PrimaryButton | default, pressed, disabled, loading (label kept, spinner, disabled) | all |
| SecondaryButton | default, pressed, disabled (e.g. Log out) | all |
| DangerButton | `danger` variant of the button, for destructive actions (e.g. the Delete account submit and its entry in Sign-in & security, Log out of all other devices); built from danger, danger-bg and danger-border tokens; states default, pressed, disabled, loading; see [ADR-0025](../tech/adr/0025-user-deletion.md) | all |
| TextLinkButton | `accent-link` and `danger-link` variants of the button (web `data-variant="accent-link"` / `"danger-link"`, iOS `.accentLink` / `.dangerLink`, Android `HarnessButtonVariant.AccentLink` / `DangerLink`): a text link for a secondary action, in `accent` (e.g. "Change photo") or in `danger` for a destructive one (e.g. "Remove photo", which a confirm dialog guards, a device's "Log out" on Devices, which has none); Body 16 / 600, no border, no background, same horizontal padding as the button so link labels line up, target at least 44 pt · 48 dp · 44 px, focus ring; states default, pressed (opacity `--opacity-lg`), disabled (opacity `--opacity-md`) | all |
| AuthSwitchLink | "No account yet? Sign up" / "Already have an account? Log in" | all |
| Avatar | circular photo crop (centre-cropped, never stretched) at 40 (header, lists), 56 (ProfileCard) and 88 (Profile, every platform); on Profile the photo actions are the Change photo and Remove photo links: below the centred avatar on every platform (side by side on web and iOS, stacked on Android), with the photo hint and status centred under them; no photo → initials on `field`, accent text (600) and a 2 px accent ring; initials rule: first letters of the first two words of the full name, else the first letter of the username, else the first letter of the email, uppercased; accessible label "Profile photo" (the image role; initials are not read separately); states default, uploading (photo dimmed to `--opacity-md`, Spinner centred, "Uploading photo…" announced politely), photo failed to load (falls back to initials); as an action ("Change photo", "Remove photo") the target is at least 44 pt (iOS) · 48 dp (Android) · 44 px (web) | all |
| ProfileCard | surface card (md radius) for the Signed-in screen: Avatar 56 on the left, then full name (Headline, only when set), @username (Label, text-secondary, only when set) and email (Mono); falls back to the email alone, so a user with no profile sees the avatar initials and the email | all |
| InfoCard | surface card, e.g. "Signed in as" + email | all |
| Spinner | indeterminate, accent | all |
| Startup | Monogram + Spinner on the background | native |
| ApiStatus | footer status text | web only |

Primary, secondary, danger, accent-link and danger-link are named variants of the native control, not separate components.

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
| Contrast | WCAG AA in light and dark: text 4.5:1, large text and UI boundaries 3:1. Verified pairs: text, text-secondary, text-muted on background / surface; on-accent on accent; danger on danger-bg; danger on background and on surface (danger-link: light 6.12:1 and 6.54:1, dark 7.90:1 and 7.23:1); border-field on field and background; accent on background and surface (accent-link: light 5.81:1 and 6.20:1, dark 9.39:1 and 8.61:1); CodeField box borders (accent and danger on field) and `code` text on field. A new pair must be checked before use. |
| Verification | Each redesign PR attaches light and dark screenshots of the screens it changes (D24). No UI or snapshot test infrastructure; behaviour stays in web page tests and native ViewModel tests. |
