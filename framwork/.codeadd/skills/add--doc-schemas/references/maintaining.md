# Maintaining add--doc-schemas

Read when you change this skill, add a schema or category, or migrate documents. A command that only writes or checks a doc does not need it.

### What `related:` Does Now

**`related:` is unchanged and stays exactly as the Reference Syntax section of `SKILL.md` defines it.** It is not deprecated and it is not rewritten.

It has one added role: it is **migration input**. The `codeadd update` migration reads the existing `related:` ids of a brownfield project and harvests them into `## Relations` as `links_to` edges. A document keeps both — the frontmatter list it always had, and the typed section derived from it.

## Schema Version

**`schema:` is the doc format version** — an integer in the YAML frontmatter that says which version of this skill's document standard the file was written to. Always write it as the build variable `{{doc-schema}}`, never as a number: the build resolves it, and a build lint warns on any literal `schema: <digit>` in markdown source, fenced examples included.

- **It moves only when the doc format changes.** It never follows the package version.
- **A document without it is schema `0` — legacy.** The one resolver is `docSchemaOf` in `.codeadd/scripts/docs-root.cjs`; nothing else decides what a missing field means.
- **Future doc migrations key off the number**, not off a guess about the file's shape.
- **JSONL outputs carry a per-line `v` instead.** The delivery index and the iteration log each keep their own `v`; neither takes a frontmatter field.
- **Files once written without frontmatter now carry a minimal one**: `iterations.md`, `build-ledger.md`, `tasks.md`, health-check reports, `design-system.md` and `code-quality-review.md` open with `type` and `schema`, and nothing more is required of them.
- **`codeadd docs migrate` stamps a legacy doc only when its deterministic checks pass, and lists every other one in the migration report** — the narrow, stated case of "stamp what you applied": the checks are what a script can verify, and the rest is the migration report's list for an agent to bring up to standard.
- **Never stamp a version you did not apply.** A command that writes a doc stamps the current value. A command that only adjusts an existing doc keeps the stamp it finds unless it brought the whole file up to the current standard.

## Format References (NOT Doc Schemas)

`references/` also holds files that describe a **machine-readable format**, not a Markdown document an agent authors. They carry no frontmatter template, no `id:` under the ID convention, no TL;DR, no depth floors and no Decision Log, and **they are deliberately absent from the Schema Index in `SKILL.md`** — listing one there would declare a machine log to be a doc, and the validation gate would then run against something that has no schema type.

| File | Describes | Read it when |
|------|-----------|--------------|
| `references/delivery-index.md` | `.codeadd/docs/delivered.jsonl` — the per-project delivery index: one JSONL line per delivered feature, its `{what, at, find}` item anchor, the four statuses, the corpus rule, the nine hard bans and the `REFUSED=` vocabulary | authoring or reading a delivery-index entry, or changing `.codeadd/scripts/delivered.cjs` |

## Known gap: generators with no fresh-reader review

Only `add-new` and `add-plan` run the fresh-reader review, and only `add-plan` runs the readback. Every other generator that writes a schema-gated doc (`add-hotfix`, `add-wiki`, `add-audit`, `add-diagnose`) passes the validation gate and stops there. An earlier version of this line routed those "other generators" to a question-only reviewer, but no command ever implemented that step and the agent it named was deleted in plan 0076. The route is not restored here: pointing at a reviewer nobody dispatches is what produced the confusion in the first place. Giving those commands a real review step is open work, not a documented behaviour.

## Self-Governance

This skill is itself at risk of becoming unmaintainable. Rules:

- **One category = one file under `references/`.** Adding a schema goes into the right category file, not into a new top-level file. If a schema does not fit any existing category, evaluate creating a new category (and update the Schema Index).
- **No inline examples of full docs.** Reference by `{{doc:}}` to a canonical example when the example exceeds a small snippet.
- **Changes to the schema registry are breaking by default.** Bump the framework version and list affected commands.
- **Audit trigger:** if `SKILL.md` or any category file exceeds 900 lines, run `/add-audit` on this skill and split.

## Cross-references

- `{{skill:add--token-efficiency/SKILL.md}}` — generic compression patterns for authoring commands/skills (compression patterns only; output length is governed here)
- `{{skill:add--resource-path-convention/SKILL.md}}` — build-time resource refs (`{{cmd:}}` / `{{skill:}}`)
- `{{skill:add--tasks-checklist/SKILL.md}}` — `tasks.md` schema (sibling, not absorbed here)
- `{{skill:add--feature-readback/SKILL.md}}` — cold-read comprehension readback; takes a doc set and a scope, never a `schema_name`, and runs after the review's fixes land
- `{{skill:add--agents-md-style/SKILL.md}}` — AGENTS.md generation rules (separate pipeline)
- `{{doc:PRD0009}}` — Documentation Context Engineering (originating PRD)
- `{{doc:PRD0012}}` — Doc Skills Consolidation
- `{{doc:PRD0019}}` — Documentation Standards Refactor (current structure: schemas by category, no length caps)

---

> **Migration note (2026-05-09, PRD0019):** Length authority extended to all agent-generated docs — advisory caps removed, depth floors and density are the universal rule. Schemas reorganized by purpose category in `references/<category>.md`. `business.md` and `technical.md` deleted; their voice principles moved to this `SKILL.md` (Universal Rules), schema-specific notation moved to the relevant category file, and JSON/compression discipline already lived in `add--token-efficiency`.
