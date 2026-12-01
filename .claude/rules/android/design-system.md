---
paths:
  - "apps/android/**"
---

# Android Design System

How Android screens use the shared design system. Source of truth for tokens, components and rationale: [docs/design/README.md](../../../docs/design/README.md) and ADR-0019. Cite sections by number (for example "design-system 2").

## 1) Tokens only

- Colours, type, shapes and sizes come from `design/theme` (`Color.kt`, `Type.kt`, `Shape.kt`, `Dimens.kt`). No colour literal, `sp` or magic `dp` outside it; screens read `MaterialTheme.colorScheme`, `MaterialTheme.typography`, `MaterialTheme.shapes`, `Dimens` and `HarnessTheme.palette` (tokens without an M3 role: text-muted, danger-border).
- `HarnessTheme` maps tokens onto M3 roles (primary = accent, onPrimary = on-accent, surfaceVariant = field, outline = border-field, outlineVariant = border, error = danger, errorContainer = danger-bg) and follows the system light/dark. No dynamic colour.
- Launcher icon and window background colours live in `res/values*/` and mirror the same tokens.
- A token change starts in `docs/design/README.md`, then the three platforms (token sync).

## 2) Named variants

- One control, named variants: `HarnessButton(variant = Primary | Secondary, loading)` wraps M3 `Button` / `OutlinedButton`. Add a variant to `HarnessButtonVariant` and `HarnessButtonDefaults`, never a parallel button.
- Loading keeps the label, shows the 16 dp spinner and disables the button.

## 3) Compose components

- Components live in `design/components`, are stateless, `internal`, with `Modifier` as the first optional parameter (conventions 5).
- Sizes: targets 48 dp minimum, fields 48 dp+, primary button 52 dp, controls radius 8 dp, cards 12 dp.
- Keep accessibility on the component: field labels, `ContentType` autofill, IME actions, error text in a polite live region (`ErrorBanner`, `FieldError`).
- Screens compose components and never hard-code a colour or size.

## 4) Verification

- Logic in the theme (token to role mapping) is covered by JVM unit tests; pure composables are not tested (testing rules).
- A redesign PR attaches light and dark emulator screenshots of the screens it changes.
