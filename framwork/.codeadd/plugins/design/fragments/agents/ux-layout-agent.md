<!-- uses:
- skill: add--ux-design
- agent: ux-flow-agent
-->

<!-- section:layout -->

**Design data — ui-ux-pro-max.** Only when the prompt carries `DESIGN_SOURCE=ui-ux-pro-max <dir>`.

**Precedence:** inspected project tokens (`design-context.md`) → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → ui-ux-pro-max → `add--ux-design` defaults.

- Style, color and typography are `@ux-flow-agent`'s: take them from `design-context.md` and never search them. A `## Design Contract` row it leaves empty stays `unknown — <why>`.
- Your one question is the chart type. A screen shows a chart and `design-context.md` names no type for it → run at most ONE search from `<dir>`: `python3 scripts/search.py "<keywords>" --domain chart`. Write the type in that component's entry and cite ui-ux-pro-max. No chart → no search.
- Never pass `--persist` — your write scope is `design-layout.md`.
- No `python3` (on Windows try `py`), or the search fails: choose the chart with the design core, with one line noting the search did not run.

<!-- /section:layout -->
