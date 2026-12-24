<!-- uses:
- skill: add--ux-design
- agent: ux-flow-agent
- agent: ux-layout-agent
- agent: ux-agent
-->

<!-- section:plan -->

**Design sources — installed by the user, one or both.** `frontend-design` sets the visual direction of a new project. `ui-ux-pro-max` is a data source for style, palette, typography and chart choice. Neither replaces the notation, the contract dimensions, the rubric or the schema gate of the design core.

**Precedence:** inspected project tokens (`design-context.md`) → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design (direction, new project only) → ui-ux-pro-max (data) → `add--ux-design` defaults.

**Locate each skill once, before the first UX dispatch.** For `ui-ux-pro-max` and for `frontend-design`, take the first match, in this order:

1. A `<skill>/SKILL.md` under the project, then under the home directory, in `.claude/skills/`, `.cursor/skills/`, `.agents/skills/`, `.agent/skills/`, `.opencode/skills/` or `.zcode/skills/` (home also `.config/opencode/skills/`).
2. For a Claude marketplace install: read `installed_plugins.json` (in `$CLAUDE_CODE_PLUGIN_CACHE_DIR`, else `~/.claude/plugins/`), take the entries under `plugins["<skill>@…"]` (an array of objects; for frontend-design also `plugins["example-skills@anthropic-agent-skills"]`), and look for `<skill>/SKILL.md` inside each `installPath`.
3. The skill loaded by name, where this engine exposes it. Take its directory from there.

Record what you found as `${DESIGN_SKILL_DIR}` (ui-ux-pro-max) and `${DESIGN_DIRECTION_DIR}` (frontend-design). One missing → send only the other's item below, no warning. Both missing → say in one line that neither ui-ux-pro-max nor frontend-design was found, send no item, and continue with the design core.

**Add these items, and nothing else, to the "pass ONLY" list of the UX dispatch prompts:**

- `DESIGN_SOURCE=ui-ux-pro-max ${DESIGN_SKILL_DIR}`, when found: to `@ux-flow-agent`, `@ux-layout-agent` and `@ux-agent`.
- `DESIGN_DIRECTION=frontend-design ${DESIGN_DIRECTION_DIR}`, when found: to `@ux-flow-agent` only. The other two receive the direction through `design-context.md`.

**This includes the generic subagents the Soft-degrade lines dispatch** when an agent is not available, and every engine whose agent files carry no design fragment. There, these lines are the only way a source reaches them, so tell them the same rules:

- The precedence above.
- `DESIGN_SOURCE`: every search carries a query and `--domain <x>` or `--design-system`, never `--persist`, and a missing `python3` (Windows: `py`) or a failed search is one line in the temp output, then the design core.
- `DESIGN_DIRECTION`: new project (fewer than 5 components, no design-system doc) only. Read its `SKILL.md` as reference for color, type and layout direction, skip its steps on code, screenshots and asking the client, and write the choice into `design-context.md` before any ui-ux-pro-max search, which then fills only what is still empty.

**At STEP add-plan.ux-consolidate, reject any frontend-design or ui-ux-pro-max value that contradicts a `design-context.md` constraint** taken from the project (an inspected token, component or pattern). Keep the inspected value and say which one was kept.

<!-- /section:plan -->
