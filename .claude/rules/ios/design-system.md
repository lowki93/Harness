---
paths:
  - "apps/ios/**"
---

# iOS Design System Rules

How the iOS app consumes the design system. Source of truth: [docs/design/README.md](../../../docs/design/README.md) (tokens, components, contrast) and the mockups in `docs/design/mockups/`. Cite sections as `ios/design-system §N`.

## 1) Tokens only

- Colours come from the colour sets in `Resources/Assets.xcassets` through the generated symbol extensions (`ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS = YES`), in dot syntax: `.foregroundStyle(.textPrimary)`, `.background(.surface, in: shape)`. Where a `Color` type is needed or the name clashes with SwiftUI (`background`), write `Color.background`. Each set has an Any and a Dark appearance; the accent token is `AccentColor` (`.accent`).
- Numeric token groups (`Spacing`, `Size`, `Radius`, `Stroke`, `Opacity`) are component-agnostic value scales named t-shirt style (`xxs`, `xs`, `sm`, `md`, `lg`, `xl`, ...), ascending by value, with the same names and values on every platform (D36). Never name a member after a component or role (`button`, `field`, `card`, `monogram`, `focusRing`, `pressed`): the call site picks the value (`.frame(minHeight: .xxl)`, `RoundedRectangle(cornerRadius: .sm)`, `lineWidth: .xs`, `.opacity(.sm)`). Only colours and fonts are role-named. The one documented exception is `Size.codeBox` (the CodeField box height, `docs/design/README.md`); do not add another.
- Spacing and Size are structs (`Spacing`, `Size`); Spacing is a `Spacing` value used in dot syntax through the stack and padding extensions in `Design/Tokens/Spacing.swift`: `HStack(spacing: .xs)`, `VStack(alignment: .leading, spacing: .lg)`, `.padding(.lg)`, `.padding(.horizontal, .md)`.
- Fonts are `Font` statics: `.font(.screenTitle)`, `.headlineStrong`, `.bodyText`, `.label`, `.mono`, `.monogramSmall`, `.monogramLarge` (the first three are named apart from SwiftUI's `Font.title`, `.headline`, `.body`).
- Never write a hex value, `Color(red:)`, `Color(.token)`, `.red` or another system colour in Swift. Never hard-code a spacing, radius, size or font: use the tokens in `Design/Tokens` (`Spacing`, `Radius`, `Size`, `Stroke`, `Opacity`, fonts).
- A new token is added to `docs/design/README.md` and the mockup first, then to all three platforms (token sync rule), with a contrast check.

## 2) Named variants

- Buttons are the native `Button` with a named style: `.buttonStyle(.primary)` for the main action, `.buttonStyle(.secondary)` (outlined, transparent fill, same 52 height) for others such as Log out, `.buttonStyle(.danger)` for a destructive action, `.accentLink` / `.dangerLink` for a secondary action shown as a text link (Change photo, Remove photo). No ad-hoc `.background` or `.padding` on a button.
- Fields use `.textFieldStyle(.harness)` (or `.harness(isInvalid:)`); content that wraps a field with other controls uses `.fieldChrome(isInvalid:)`.
- A new look is a new named style in `Design/Style/<Type>/`, one file per style, never a one-off modifier chain in a screen.
- Styles read `isEnabled` and `isPressed` for the disabled and pressed looks; targets stay at least 44 pt (both buttons 52, field 48; every fixed size lives in the single `Size` struct).

## 3) Compose components

- Pushed screens show no `BrandHeader` and no Cancel button: the title goes in the navigation bar (`.navigationTitle`, inline) beside the native back, hidden only while a form submits (`.navigationBarBackButtonHidden(viewModel.isSubmitting)`).
- Screens compose `Design/Components`: `BrandHeader` (root screens only), `Monogram`, `Avatar` (photo in a circle or initials, labelled "Profile photo"), `ProfileCard` (Avatar 56 + full name, @username, email), `PasswordField`, `ErrorBanner` (form-level, announces itself to VoiceOver), `FieldError`, `FieldHint`, `StartupView`. Screens do not rebuild them.
- Screen-specific text stays in the String Catalog; components take `LocalizedStringKey` for labels and a formatted `String` for error messages (`ios/conventions §6`).
- Keep accessibility: the password eye button keeps its "Show password" / "Hide password" labels, and `textContentType` stays set on credential fields.
- Helpers are private extensions, and switches are flat (`ios/conventions §2`).
- Loading remote content: show the static `Placeholder` (`Design/Components/Feedback/Placeholder.swift`) shaped like the content, with one accessible label; no spinner, no shimmer. Spinners stay for in-place actions (ADR-0036).
  One accessibility element carries the label (`accessibilityElement(children: .ignore)`).

## 4) Verification

- Pure views and assets have no unit test. Each redesign PR attaches light and dark simulator screenshots of the screens it changes.

## 5) Error models, folders, sizing

- Folders: `Design/Tokens`, `Design/Style/{Button,TextField,Card}`, `Design/Components/{Brand,Field,Feedback,Content}`, `Design/Formatter`.
- Error models are used directly: view models expose `AuthError?` (banner, server answers) and `CredentialsError?` (per field, including `missingEmail` / `missingPassword` on log in); `AuthErrorFormatter` turns both into text, `AuthError` is formatted with a required `.logIn`, `.signUp` or `.verify` context; errors that cannot happen on that screen read as unexpected. No per-screen error enums.
- Components and styles never force `maxWidth` or `maxHeight` `.infinity`; callers size them. A full-width button sizes its label (`HStack { … }.frame(maxWidth: .infinity)`), the screen centres `StartupView` and gives it the background. Cards (`ErrorBanner`, `InfoCard`) keep only their content: the caller sizes first (`.frame(maxWidth: .infinity, alignment: .leading)`), then applies `.bannerBackground()` or `.cardBackground()` from `Design/Style/Card`. No `Spacer` to fill the width.
