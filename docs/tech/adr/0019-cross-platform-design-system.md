# 0019 - Cross-platform design system

**Status:** Accepted
**Date:** 2026-12-01

## Context

Web is unstyled HTML, iOS and Android use stock defaults, and there is no logo, icon or colour identity. The three apps also differ in copy, error placement and loading feedback. [ADR-0003](0003-skeleton-layout-apps-and-packages.md) and [ADR-0009](0009-front-request-layers.md) kept a shared design system out of scope; the redesign work item brings it in (D2, D18).

## Decision

- **Identity** (D1, D4): "tech dark" with a teal accent, monospace for details, small radius. Light and dark palettes are both defined; all three apps follow the system setting. System sans and system mono only, no downloaded fonts (D7).
- **One design system per platform** (D18): tokens (light and dark colours, type, spacing, radius) and reusable components (brand header, text field, password field, primary and secondary buttons, error banner, field error, startup). Screens only compose components and never hard-code a colour or size.
  - iOS: `Design/Tokens` + `Design/Style/{Button,TextField,Card}` + `Design/Components/{Brand,Field,Feedback,Content}` (layout of [ADR-0017](0017-ios-app-layout.md)).
  - Android: `design/{tokens,theme,style,components}` ([ADR-0018](0018-android-app-layout.md)).
  - Web: CSS variables in `src/styles` (split by type) + `src/components/{brand,control,field,feedback,content}`.
- **Tokens are mirrored per platform**, from the token table in `docs/design/README.md`; there is no shared cross-platform token package.
- **Named variants on native controls** (D19), `primary` and `secondary`:
  - iOS: `ButtonStyle` / `TextFieldStyle` (`.buttonStyle(.primary)`), loading through the label.
  - Android: M3 theme + `HarnessButtonDefaults` + a thin `HarnessButton(variant, loading)` wrapping the M3 `Button`.
  - Web: native `<button data-variant>` styled in CSS from token variables; a small Button component only for loading.
- **Icon** (D2): a minimal `H_` monogram is the iOS and Android app icon (dark tile), the web favicon, and the brand header on screens.
- **Accessibility** (D16, never cut): WCAG AA contrast in light and dark, visible teal focus ring (one exception on web and iOS: the CodeField's focus cue is its active box, see the amendment below), targets of at least 44 pt / 48 dp / 44 px, existing behaviours kept (labels, keyboard submit, autofill, announced errors, masked password).
- **Design source** (D20): the reference mockup canvas sources (`canvas.json` + `.dc.html`) are committed under `docs/design/mockups/` and stay the editable source; `docs/design/README.md` holds tokens, components, conventions and the canvas link.
- **Rules** (D21): one path-scoped rule per platform, `.claude/rules/{ios,android,web}/design-system.md` ([ADR-0007](0007-path-scoped-platform-coding-rules.md)): tokens only, named variants, compose components, link to `docs/design`.

**Amendment (2026-12-05):** on web and iOS the CodeField's focus cue is its active box (accent border and caret). There is no ring around the row of boxes, and a full, focused code field shows no focus cue. Android keeps the last box active when the field is full (and spreads the boxes across the field); the web row is centred (D3). This is the one documented exception to the focus ring; every other interactive element keeps it (D2 of work item 20261204-web-code-field-outline).

## Rationale

A design system keeps the three apps consistent and makes future screens cheap. Each platform uses its own idiom with one shared vocabulary, and keeping the mockup as the editable source lets the design evolve with history.

## Alternatives Considered

- Per-screen restyle without a system (D18): rejected; consistency would depend on copying values by hand.
- Other visual directions (D1): the calmer indigo option was recommended, but the developer-tool tone was preferred.
- A shared token package generated for all platforms (D23): rejected for now; 13 colours do not justify a generator. Revisit if the mirrored files drift.

## Consequences

- Each platform gains a design layer and a rule file; new screens must compose it.
- A token change is made in the mockup and doc, then mirrored in three places.
- Light and dark are verified by side-by-side screenshots of the four screens on three apps (D5), attached to each PR; no UI or snapshot test infrastructure is added (D24). Behaviour stays covered by web page tests and native ViewModel tests.

## History

| Date | Change |
|---|---|
| 2026-12-01 | Created |
| 2026-12-01 | Token sync (D23) and test seams (D24) settled during planning |
| 2026-12-05 | Accessibility amended: CodeField focus cue is its active box, no group ring, none when full, on web and iOS; Android keeps the last box active when full (D2 of 20261204-web-code-field-outline) |
| 2026-12-13 | Loading states amended: static Placeholder by default, Spinner for in-place actions only ([ADR-0036](0036-static-loading-placeholders-by-default.md)) |
