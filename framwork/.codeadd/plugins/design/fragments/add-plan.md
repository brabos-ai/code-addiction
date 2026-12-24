<!-- uses:
- skill: add--ux-design
- agent: ux-flow-agent
- agent: ux-layout-agent
- agent: ux-agent
-->

<!-- section:plan -->

**Design skills — installed by the user, one or both.** `frontend-design` sets the visual direction of a new project. `ui-ux-pro-max` is a data source for style, palette, typography and chart choice. Neither replaces the notation, the contract dimensions, the rubric or the schema gate of the design core.

**Precedence:** inspected project tokens (`design-context.md`) → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design (direction, new project only) → ui-ux-pro-max (data) → `add--ux-design` defaults.

**Locate each skill once, before the first UX dispatch,** with the file search and read tools, never `ls` or another shell command (a headless run denies it on the home directory). For `ui-ux-pro-max` and for `frontend-design`, take the first match, in this order:

1. A `<skill>/SKILL.md` under the project, then under the home directory, in `.claude/skills/`, `.cursor/skills/`, `.agents/skills/`, `.agent/skills/`, `.opencode/skills/` or `.zcode/skills/` (home also `.config/opencode/skills/`).
2. For a Claude marketplace install: read `installed_plugins.json` (in `$CLAUDE_CODE_PLUGIN_CACHE_DIR`, else `~/.claude/plugins/`), take the entries under `plugins["<skill>@…"]` (an array of objects; for frontend-design also `plugins["example-skills@anthropic-agent-skills"]`), and look for `<skill>/SKILL.md` inside each `installPath`.
3. The skill loaded by name, where this engine exposes it. Take its directory from there.

Record what you found as `${DESIGN_SKILL_DIR}` (ui-ux-pro-max) and `${DESIGN_DIRECTION_DIR}` (frontend-design). Both missing → say in one line that neither ui-ux-pro-max nor frontend-design was found, and continue with the design core.

**One owner per question and at most one search each, for the whole plan:** `@ux-flow-agent` owns style, color and typography, `@ux-layout-agent` owns the chart type, `@ux-agent` owns UX evidence. No agent searches what another owns. Each dispatch step below names the design lines its prompt carries: copy them as written, with no advice of your own on when or how to search.

**At STEP add-plan.ux-consolidate, reject any frontend-design or ui-ux-pro-max value that contradicts a `design-context.md` constraint** taken from the project (an inspected token, component or pattern). Keep the inspected value and say which one was kept.

<!-- /section:plan -->

<!-- section:flow-prompt -->
- **Design lines (part of the list above):** `DESIGN_SOURCE=ui-ux-pro-max ${DESIGN_SKILL_DIR}` when ui-ux-pro-max was located, and `DESIGN_DIRECTION=frontend-design ${DESIGN_DIRECTION_DIR}` when frontend-design was located. A prompt missing the line of a skill you located is a defect: add it before you dispatch. Outside Claude Code, or for a generic subagent, add one more: "Read `{{addpath:plugins/design/fragments/agents/ux-flow-agent.md}}` first and follow it".
<!-- /section:flow-prompt -->

<!-- section:layout-prompt -->
- **Design lines (part of the list above):** `DESIGN_SOURCE=ui-ux-pro-max ${DESIGN_SKILL_DIR}` when ui-ux-pro-max was located. A prompt missing the line of a skill you located is a defect: add it before you dispatch. Outside Claude Code, or for a generic subagent, add one more: "Read `{{addpath:plugins/design/fragments/agents/ux-layout-agent.md}}` first and follow it".
<!-- /section:layout-prompt -->

<!-- section:critique-prompt -->
- **Design lines (part of the list above):** `DESIGN_SOURCE=ui-ux-pro-max ${DESIGN_SKILL_DIR}` when ui-ux-pro-max was located. A prompt missing the line of a skill you located is a defect: add it before you dispatch. Outside Claude Code, or for a generic subagent, add one more: "Read `{{addpath:plugins/design/fragments/agents/ux-agent.md}}` first and follow it".
<!-- /section:critique-prompt -->
