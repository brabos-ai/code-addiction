<!-- uses:
- skill: add--ux-design
- agent: ux-flow-agent
- script: design-skills.cjs
-->

<!-- section:plan -->

**Design skill: `frontend-design`, installed by the user.** It decides style, color and typography in a new project. It does not replace the notation, the contract dimensions, the rubric or the schema gate of the design core.

**Run this once, before the first UX dispatch,** from the project root:

```bash
node .codeadd/scripts/design-skills.cjs
```

It finds the skill and prints the line `@ux-flow-agent`'s prompt carries. Its answer is final: never look for the skill yourself and never decide whether it applies. It printed `DESIGN_NOTICE=` → show the user that text whole and unchanged now, and once more in the design contract line of the final report. Never stop or ask because of it: continue with the design core.

**Precedence:** inspected project tokens (`design-context.md`) → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design → `add--ux-design` defaults.

**At STEP add-plan.ux-consolidate, reject any frontend-design value that contradicts a `design-context.md` constraint** taken from the project (an inspected token, component or pattern). Keep the inspected value and say which one was kept. Keep the palette, fonts and direction rules of `design-context.md` as they are: no default replaces them.

<!-- /section:plan -->

<!-- section:flow-prompt -->
- **Design line (part of the list above):** what `design-skills.cjs` printed under `[ux-flow-agent]`, copied whole and unchanged, with no advice of your own. `(no design line)` → add nothing.
<!-- /section:flow-prompt -->
