# 0036 - Static loading placeholders by default

**Status:** Accepted
**Date:** 2026-12-13

## Context

[ADR-0030](0030-live-profile-updates-over-sse.md) D24 gave the ProfileCard a static loading variant (field-colour circle and bars, no shimmer, announced as "Loading profile"). Notifications needed a loading state too, and the owner chose the same look over an animated shimmer. Elsewhere screens still show a spinner (Devices, Profile screen) or a visible hint. [ADR-0019](0019-cross-platform-design-system.md) owns the design-system components, so the look needs one shared primitive and one rule.

## Decision

- A screen that loads remote content shows a **static placeholder shaped like its content** (border-colour bars, circles, tiles and pills) instead of a spinner. No shimmer, no animation.
- The placeholder block carries **one accessible label** ("Loading notifications", "Loading settings", "Loading profile"); the individual shapes are hidden from assistive tech.
  - Web: wrapper with `aria-busy`, shapes `aria-hidden`, the label as visually-hidden `role="status"` text (it counts as the state's text, so `findByText` still works).
  - iOS and Android: one accessibility element carrying the label.
- Each client has a design-system `Placeholder` in `feedback` (shapes `bar`, `circle`, `tile`, `pill`; the caller sizes it from tokens): web `apps/web/src/components/feedback/Placeholder.tsx`, iOS `Design/Components/Feedback/Placeholder.swift`, Android `design/components/feedback/Placeholder.kt`. Content-shaped blocks such as `NotificationRowPlaceholder` compose it.
- **Spinners stay only for in-place actions**: button loading and uploads.
- **Migration (D3).** The rule applies to every new or touched screen. Existing spinners (Devices, Profile screen) migrate when those screens are next touched.

## Rationale

The app already has one placeholder look (D24). Extracting it keeps loading states consistent, calm and free of motion, and a layout-shaped block avoids a jump when content arrives. A shimmer would add animation to maintain on three clients and a reduced-motion path. Migrating only touched screens keeps changes small.

## Alternatives Considered

- **Animated shimmer.** Rejected by the owner: extra animation on three clients, contradicts D24.
- **Keep spinners.** Rejected: no layout hint, inconsistent with the ProfileCard.
- **Migrate every spinner now.** Rejected: out of scope for the Notifications work.

## Consequences

- New loading states have one documented default and one component to reuse.
- Spinners and placeholders coexist until Devices and the Profile screen are touched.
- Native placeholders have no test seam; they are checked by build and screenshots.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Created; generalises ADR-0030 D24, extends ADR-0019 |
