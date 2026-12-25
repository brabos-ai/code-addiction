<!-- uses:
- skill: add--ux-design
-->

<!-- section:direction -->

**Design direction, before you write `design-context.md`.** Only when the prompt carries `DESIGN_DIRECTION`. No line → use the design core.

**Precedence:** inspected project tokens → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design → `add--ux-design` defaults.

**`DESIGN_DIRECTION=frontend-design <dir>`** — a new project, and this skill decides style, color and typography. Use no other design skill and run no design search, even when one is installed.

- Read `<dir>/SKILL.md` as reference for color, type and layout direction. It is written for whoever builds the page: skip its steps on writing code, taking screenshots and asking the client, and never stop to ask.
- These are product screens, used many times: familiar patterns and legibility come first, and ONE element carries the identity.
- Derive the direction from the product and audience in `about.md`, and replace any choice that would fit any other product just as well.
- Choose the whole palette and every font yourself. `theme.colors` carries at least `background`, `foreground`, `primary`, `border` and `destructive`, and `theme.fonts` at least `display` and `body`. ⛔ Never write either one empty.
- Add at most 5 direction rules to `constraints` (tone, layout, the identity element, what to avoid). Cite frontend-design as the source. Never replace an inspected token.

<!-- /section:direction -->
