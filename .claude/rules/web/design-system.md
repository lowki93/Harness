---
paths:
  - "apps/web/**"
---

# Web Design System

The web side of the cross-platform design system. Tokens, type, components and rules: [docs/design/README.md](../../../docs/design/README.md) (source of truth, ADR-0019).

## Rules

- Tokens only: colours, sizes, spacing, radii and focus come from the CSS variables in `src/styles/tokens.css`. Never hard-code a colour or a size in a component or a page. A new value goes in `docs/design/README.md` first, then in the tokens.
- Dark and light follow `prefers-color-scheme` through the variables; do not branch on the theme in components.
- Named variants: a button is the native `<button data-variant="primary|secondary">`, rendered by `Button` (`variant`, `loading`). Do not add one-off button styles.
- Screens compose the components in `src/components/` (`BrandHeader`, `TextField`, `PasswordField`, `FieldError`, `FieldHint`, `ErrorBanner`, `Button`, `ApiStatus`) and never restyle them.
- Styles live in `src/styles/components.css`, keyed on component class names and `data-*` attributes.
- Accessibility: visible `:focus-visible` accent ring on every interactive element, targets at least 44 px, field 48 px, primary button 52 px, errors linked with `aria-describedby`, form-level errors in `ErrorBanner` (`role="alert"`).
- Fonts: system sans and `ui-monospace` only, no downloaded fonts.
