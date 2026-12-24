<!-- uses:
- skill: add--ux-design
-->

<!-- section:direction -->

**Design direction — before you write `design-context.md`.** The prompt may carry `DESIGN_DIRECTION=frontend-design <dir>`, `DESIGN_SOURCE=ui-ux-pro-max <dir>`, both or none.

**Precedence:** inspected project tokens → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design (direction, new project only) → ui-ux-pro-max (data) → `add--ux-design` defaults.

**`DESIGN_SOURCE` present:** run no search yet. Write only what the project and the direction give, and leave the rest of `theme` empty, not filled from defaults. The data step, after the file is written, fills it.

**`DESIGN_DIRECTION` — new project** (fewer than 5 components) with no `.codeadd/docs/design-system.md` **only.** Otherwise do not read the skill.

- Read `<dir>/SKILL.md` as reference for color, type and layout direction. It is written for whoever builds the page: skip its steps on writing code, taking screenshots and asking the client, and never stop to ask.
- These are product screens, used many times: familiar patterns and legibility come first, and ONE element carries the identity.
- Derive the direction from the product and audience in `about.md`, and replace any choice that would fit any other product just as well.
- Write palette and fonts into `design-context.md` `theme`, and at most 5 direction rules into `constraints` (tone, layout, the identity element, what to avoid). Cite frontend-design as the source. Never replace an inspected token.

<!-- /section:direction -->

<!-- section:data -->

**Design data — after `design-context.md` is written.** Only when the prompt carries `DESIGN_SOURCE=ui-ux-pro-max <dir>`.

1. Look at `theme.colors` and `theme.fonts` in the file you wrote. Both filled → no search, go on to the flow analysis.
2. Something is empty → run ONE search from `<dir>`, the only one you run:
   - **New project, no `.codeadd/docs/design-system.md` and no `DESIGN_DIRECTION` in the prompt:** `python3 scripts/search.py "<product and domain keywords>" --design-system`.
   - **Any other case:** `python3 scripts/search.py "<keywords>" --domain color` when the colors are empty, else `--domain typography`. Never `--design-system`.
3. Add the result to the empty fields only (`--design-system` also gives the style, for `constraints`), and cite ui-ux-pro-max as the source. Never replace a value already in the file. What is still empty takes the design core defaults.

- Never pass `--persist` — it writes `design-system/<slug>/MASTER.md` into the repo, and your write scope is `design-context.md` and `design-flow.md`.
- No `python3` (on Windows try `py`), or the search fails: say so in one line in `design-context.md` and continue with the design core.

<!-- /section:data -->
