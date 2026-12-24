<!-- uses:
- skill: add--ux-design
-->

<!-- section:direction -->

**Design sources — frontend-design and ui-ux-pro-max.** Each applies only when the prompt carries its line: `DESIGN_DIRECTION=frontend-design <dir>`, `DESIGN_SOURCE=ui-ux-pro-max <dir>`. One, both or none may be there.

**Precedence:** inspected project tokens → `.codeadd/docs/design-system.md` (or a user-made `design-system/<slug>/MASTER.md`) → frontend-design (direction, new project only) → ui-ux-pro-max (data) → `add--ux-design` defaults.

**`DESIGN_DIRECTION` — new project** (fewer than 5 components) with no `.codeadd/docs/design-system.md` **only.** Otherwise do not read the skill.

- Read `<dir>/SKILL.md` as reference for color, type and layout direction. It is written for whoever builds the page: skip its steps on writing code, taking screenshots and asking the client, and never stop to ask.
- These are product screens, used many times: familiar patterns and legibility come first, and ONE element carries the identity.
- Derive the direction from the product and audience in `about.md`, and replace any choice that would fit any other product just as well.
- Write palette and fonts into `design-context.md` `theme`, and at most 5 direction rules into `constraints` (tone, layout, the identity element, what to avoid). Cite frontend-design as the source. Never replace an inspected token.

**`DESIGN_SOURCE`:**

- **New project** with no `.codeadd/docs/design-system.md`: run at most ONE search from `<dir>`. Without a frontend-design direction: `python3 scripts/search.py "<product and domain keywords>" --design-system`, and take palette, font pairing and style into `design-context.md` `theme` and `constraints`. With one: search only for what it left empty, with `--domain color` or `--domain typography`, and never change what it set. Cite ui-ux-pro-max as the source.
- **Established project:** fill ONLY the dimensions the inspection left empty. Never override an inspected token.
- Never pass `--persist` — it writes `design-system/<slug>/MASTER.md` into the repo, and your write scope is `design-context.md` and `design-flow.md`.
- No `python3` (on Windows try `py`), or the search fails: say so in one line in `design-context.md` and continue with the frontend-design direction, when there is one, and the design core.

<!-- /section:direction -->
