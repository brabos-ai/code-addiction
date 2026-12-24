<!-- uses:
- skill: add--ux-design
-->

<!-- section:direction -->

**Design source — before you write `design-context.md`.** The prompt carries `DESIGN_DIRECTION`, or `DESIGN_SOURCE` with `DESIGN_SEARCH`, or neither. Follow the block of the line you got. No line → use the design core.

**Precedence:** inspected project tokens → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design → ui-ux-pro-max → `add--ux-design` defaults.

**`DESIGN_DIRECTION=frontend-design <dir>`** — a new project, and this skill decides style, color and typography. Run no search.

- Read `<dir>/SKILL.md` as reference for color, type and layout direction. It is written for whoever builds the page: skip its steps on writing code, taking screenshots and asking the client, and never stop to ask.
- These are product screens, used many times: familiar patterns and legibility come first, and ONE element carries the identity.
- Derive the direction from the product and audience in `about.md`, and replace any choice that would fit any other product just as well.
- Choose the whole palette and every font yourself. `theme.colors` carries at least `background`, `foreground`, `primary`, `border` and `destructive`, and `theme.fonts` at least `display` and `body`. ⛔ Never write either one empty.
- Add at most 5 direction rules to `constraints` (tone, layout, the identity element, what to avoid). Cite frontend-design as the source. Never replace an inspected token.

**`DESIGN_SOURCE=ui-ux-pro-max <dir>`** — run at most ONE search from `<dir>`, by the value of `DESIGN_SEARCH`:

- **`design-system`** (new project): `python3 scripts/search.py "<product and domain keywords>" --design-system`. Take palette, font pairing and style into `theme` and `constraints`.
- **`gaps`** (existing project): search only for what the inspection left empty, with `--domain color` when it found no colors, else `--domain typography` when it found no fonts. It found both → no search. Never override an inspected token.
- Cite ui-ux-pro-max as the source. Never pass `--persist` — it writes `design-system/<slug>/MASTER.md` into the repo, and your write scope is `design-context.md` and `design-flow.md`.
- No `python3` (on Windows try `py`), or the search fails: say so in one line in `design-context.md` and continue with the design core.

<!-- /section:direction -->
