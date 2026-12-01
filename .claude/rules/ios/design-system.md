---
paths:
  - "apps/ios/**"
---

# iOS Design System Rules

How the iOS app consumes the design system. Source of truth: [docs/design/README.md](../../../docs/design/README.md) (tokens, components, contrast) and the mockups in `docs/design/mockups/`. Cite sections as `ios/design-system §N`.

## 1) Tokens only

- Colours come from the colour sets in `Resources/Assets.xcassets` through the generated symbols: `Color(.background)`, `Color(.textPrimary)`, `Color(.danger)`. Each set has an Any and a Dark appearance; the accent token is `AccentColor` (`Color(.accent)`).
- Never write a hex value, `Color(red:)`, `.red` or another system colour in Swift. Never hard-code a spacing, radius, size or font: use `Spacing`, `Radius`, `ControlSize` and `Typography` (`Design/Style`).
- A new token is added to `docs/design/README.md` and the mockup first, then to all three platforms (token sync rule), with a contrast check.

## 2) Named variants

- Buttons are the native `Button` with a named style: `.buttonStyle(.primary)` for the main action, `.buttonStyle(.secondary)` for others such as Log out. No ad-hoc `.background` or `.padding` on a button.
- Fields use `.textFieldStyle(.harness)` (or `.harness(isInvalid:)`); content that wraps a field with other controls uses `.fieldChrome(isInvalid:)`.
- A new look is a new named style in `Design/Style`, never a one-off modifier chain in a screen.
- Styles read `isEnabled` and `isPressed` for the disabled and pressed looks; targets stay at least 44 pt (primary button 52, field 48).

## 3) Compose components

- Screens compose `Design/Components`: `BrandHeader`, `Monogram`, `PasswordField`, `ErrorBanner` (form-level, announces itself to VoiceOver), `FieldError`, `FieldHint`, `StartupView`. Screens do not rebuild them.
- Screen-specific text stays in the String Catalog; components take `LocalizedStringKey` for labels and a formatted `String` for error messages (`ios/conventions §6`).
- Keep accessibility: the password eye button keeps its "Show password" / "Hide password" labels, and `textContentType` stays set on credential fields.
- Helpers are private extensions, and switches are flat (`ios/conventions §2`).

## 4) Verification

- Pure views and assets have no unit test. Each redesign PR attaches light and dark simulator screenshots of the screens it changes.
