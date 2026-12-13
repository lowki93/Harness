---
paths:
  - "apps/android/**"
---

# Android Design System

How Android screens use the shared design system. Source of truth for tokens, components and rationale: [docs/design/README.md](../../../docs/design/README.md) and ADR-0019. Cite sections by number (for example "design-system 2").

## 1) Tokens only

- Colours, type, shapes and sizes come from `design/tokens` (`Color.kt`, `Type.kt`, `Shape.kt`, `Spacing.kt`, `Size.kt`, `Radius.kt`, `Stroke.kt`, `Opacity.kt`). No colour literal, `sp` or magic `dp` outside it (`Spacing`, `Size`, `Radius`, `Stroke` and `Opacity` are component-agnostic value scales named xxs..xxxxl / sm, md, lg / xs, sm, md, with no component names; the call site picks the value, and only `Color` and `Type` are role-named; the one documented exception is `Size.CodeBox`, the CodeField box height, in `docs/design/README.md`); screens read `MaterialTheme.colorScheme`, `MaterialTheme.typography`, `MaterialTheme.shapes`, `Spacing` / `Size` / `Radius` / `Stroke` / `Opacity` and `HarnessTheme.palette` (tokens without an M3 role: text-muted, danger-border).
- `design/theme/HarnessTheme` maps tokens onto M3 roles (primary = accent, onPrimary = on-accent, surfaceVariant = field, outline = border-field, outlineVariant = border, error = danger, errorContainer = danger-bg) and follows the system light/dark. No dynamic colour.
- Launcher icon and window background colours live in `res/values*/` and mirror the same tokens.
- A token change starts in `docs/design/README.md`, then the three platforms (token sync).

## 2) Named variants

- One control, named variants: `HarnessButton(variant = Primary | Secondary | Danger | AccentLink | DangerLink, loading)` wraps M3 `Button` / `OutlinedButton` / `TextButton` (the link variants). Add a variant to `HarnessButtonVariant` and `HarnessButtonDefaults` (`design/style/button`; the button itself is in `design/components/control`), never a parallel button.
- Loading keeps the label, shows the `Size.Xxs` spinner and disables the button.

## 3) Compose components

- Pushed screens show no `BrandHeader` (root screens only: Log in, Signed in) and no Cancel button: they open with `BackBar(title, onBack)` (Back and the title centred on one row); the system back does the same.
- Components live in `design/components/{brand,field,feedback,content,control}`, are stateless, `internal`, with `Modifier` as the first optional parameter (conventions 5).
- Components never size themselves: the outer layout of a `design/components` composable takes its size only from the caller's `modifier` (no `fillMaxWidth` / `fillMaxSize` on it). Inside, a child may fill its parent when that parent is sized by the caller (e.g. `LabeledField`'s field fills a column sized with `IntrinsicSize.Max`). Card and banner fills are `Modifier` extensions in `design/style/card` applied after the caller's size.
- Styles (button defaults, focus ring, text field colours, card modifiers) live in `design/style/{button,focus,textfield,card}`.
- Sizes: targets 48 dp minimum (`Size.Xl`), fields `Size.Xl`, buttons `Size.Xxl`, controls `Radius.Sm`, cards `Radius.Md`.
- Keep accessibility on the component: field labels, `ContentType` autofill, IME actions, error text in a polite live region (`ErrorBanner`, `FieldError`).
- Screens compose components and never hard-code a colour or size.
- Loading remote content: show the static `Placeholder` (`design/components/feedback/Placeholder.kt`) shaped like the content, with one accessible label; no spinner, no shimmer. Spinners stay for in-place actions (ADR-0036).
  One semantics node carries the label (`clearAndSetSemantics`).

## 4) Verification

- Logic in the theme (token to role mapping) is covered by JVM unit tests; pure composables are not tested (testing rules).
- A redesign PR attaches light and dark emulator screenshots of the screens it changes.
