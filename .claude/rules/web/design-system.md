---
paths:
  - "apps/web/**"
---

# Web Design System

The web side of the cross-platform design system. Tokens, type, components and rules: [docs/design/README.md](../../../docs/design/README.md) (source of truth, ADR-0019).

## Rules

- Tokens only: colours, type, spacing, sizes, radii, strokes, opacities and focus come from the CSS variables in `src/styles/tokens.css`. Numeric groups are value scales named t-shirt style and ascending (`--space-xxs…xl`, `--size-xxxs…xxxxxl`, `--radius-sm/md/lg`, `--stroke-xs/sm/md`, `--opacity-sm/md/lg`), never by component or role (no `--size-button`, `--radius-card`); the call site gives the meaning. Only colours and type keep role names. The one documented exception is `--size-code-box` (the CodeField box height), recorded in `docs/design/README.md`; do not add another. Never hard-code a colour or a size in a component or a page. A new value goes in `docs/design/README.md` first, then in the tokens.
- Dark and light follow `prefers-color-scheme` through the variables; do not branch on the theme in components.
- Named variants: a button is the native `<button data-variant="primary|secondary|danger|accent-link|danger-link">`, rendered by `Button` (`variant`, `loading`, `incomplete`: looks and announces as disabled but stays focusable, and a submit click still reaches the form to show every invalid field's error). Do not add one-off button styles.
- Screens compose the components in `src/components/` (`brand/`: `BrandHeader`, `Monogram`; `control/`: `Button`, `Spinner`; `field/`: `TextField`, `PasswordField`, `SelectField`, `TextAreaField`, `FieldError`, `FieldHint`; `feedback/`: `ErrorBanner`, `ApiStatus`; `content/`: anything else, e.g. `PageBar` (a pushed page's Back link and title on one row; pushed pages show no `BrandHeader` and no Cancel button), `Avatar` (circle photo or initials, labelled "Profile photo", sizes by `data-size` built from existing tokens: card 56, page 88), `ProfileCard`, `ConfirmDialog`, `ActivityRow`, `ActivityRowPlaceholder`) and never restyle them.
- Styles live in `src/styles/` split by type (`tokens`, `button`, `field`, `card`, `feedback`, `layout`), keyed on component class names and `data-*` attributes.
- Components never size themselves: no `width: 100%` or `flex` on a component class. Page and layout classes (`layout.css`) size them; a component's own internal grid or flex arrangement is fine.
- Accessibility: visible `:focus-visible` accent ring on every interactive element (exception: the CodeField's focus cue is its active box, no group ring, none when full; ADR-0019), targets at least 44 px, field 48 px, primary button 52 px, errors linked with `aria-describedby`, form-level errors in `ErrorBanner` (`role="alert"`).
- Fonts: system sans and `ui-monospace` only, no downloaded fonts.
- Loading remote content: show the static `Placeholder` (`src/components/feedback/Placeholder.tsx`, shapes `bar`, `circle`, `tile`, `pill`) shaped like the content, with one accessible label; no spinner, no shimmer. The wrapper has `aria-busy`, the shapes are `aria-hidden`, the label is visually-hidden `role="status"` text. Spinners stay for in-place actions (ADR-0036).
