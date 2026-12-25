<!-- uses:
- skill: add--ux-design
- agent: ux-flow-agent
- agent: ux-layout-agent
- agent: ux-agent
- script: design-skills.cjs
-->

<!-- section:plan -->

**Design skills — installed by the user, one or both.** `frontend-design` decides style, color and typography in a new project. `ui-ux-pro-max` is a data source: it covers those three only when frontend-design does not apply, and chart types and UX evidence always. Neither replaces the notation, the contract dimensions, the rubric or the schema gate of the design core.

**Run this once, before the first UX dispatch,** from the project root:

```bash
node .codeadd/scripts/design-skills.cjs
```

It finds the skills and prints the lines each UX agent's prompt carries. Its answer is final: never look for the skills yourself and never decide which one applies. `DESIGN_SKILLS=none` → say so in one line and continue with the design core.

**Precedence:** inspected project tokens (`design-context.md`) → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design → ui-ux-pro-max → `add--ux-design` defaults.

**At STEP add-plan.ux-consolidate, reject any frontend-design or ui-ux-pro-max value that contradicts a `design-context.md` constraint** taken from the project (an inspected token, component or pattern). Keep the inspected value and say which one was kept. Keep the palette, fonts and direction rules of `design-context.md` as they are: no default and no other source replaces them.

<!-- /section:plan -->

<!-- section:flow-prompt -->
- **Design lines (part of the list above):** the lines `design-skills.cjs` printed under `[ux-flow-agent]`, copied whole and unchanged, with no advice of your own on when or how to search. `(no design line)` → add nothing.
<!-- /section:flow-prompt -->

<!-- section:layout-prompt -->
- **Design lines (part of the list above):** the lines `design-skills.cjs` printed under `[ux-layout-agent]`, copied whole and unchanged, with no advice of your own on when or how to search. `(no design line)` → add nothing.
<!-- /section:layout-prompt -->

<!-- section:critique-prompt -->
- **Design lines (part of the list above):** the lines `design-skills.cjs` printed under `[ux-agent]`, copied whole and unchanged, with no advice of your own on when or how to search. `(no design line)` → add nothing.
<!-- /section:critique-prompt -->
