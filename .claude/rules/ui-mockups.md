# UI Mockups

Apply to every change that touches what a user sees, on any platform (`apps/web`, `apps/ios`, `apps/android`): a new screen or page, a moved or removed section, a new or changed component, a layout, navigation or visible-copy change.

## Rules

- Show mockups to the user before writing the plan's tasks or any UI code, and get their approval. A plan or spec for a visual change is not ready until its mockups are approved.
- Draw every screen the change touches, before and after when a screen changes, and the states that matter (loading, empty, filled, error, limit reached, dialogs).
- Build the mockups from the design system ([docs/design/README.md](../../docs/design/README.md)): existing components, tokens and copy, so what is approved is what gets built.
- When the user picks between options, record the choice (in `decisions.md` under an agentic workflow) and keep the approved mockup's layout and copy in the implementation.
- A later change to the approved layout goes back to the user with an updated mockup.
