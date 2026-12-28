<!-- uses:
- agent: e2e-agent
- agent: qa-agent
- agent: ux-agent
- skill: add--qa
- skill: add--qa/references/coordinator.md
- skill: add--doc-schemas
- skill: add--doc-schemas/references/new-feature.md (conditional)
- skill: add--doc-schemas/references/schemas/feature-design.md
- command: /add-qa-setup
- command: /add-plan
- command: /add-build
- command: /add-done
- script: qa-preflight.cjs
- script: qa-evidence.cjs
- script: feature-skills.cjs
-->

<!--
FIVE sections. STEP qa-pipeline.judge arrives as judge-head + judge-tail rather than one
block, and that split is now VESTIGIAL — read this before assuming it guards
something.

It was created because the `plugin:playwright:drive` pair sat inside STEP qa-pipeline.judge, at
the `**WAIT-ALL before STEP qa-pipeline.merge-write-per.**` line, and a feature pair may not enclose it:
assertEmptyMarkerPairs refuses a pair with content between its comments, and a
nested pair would put the plugin's markers inside this feature's block. Splitting
STEP qa-pipeline.judge around the plugin pair avoided both.

It did not work. The anchor line the plugin resolved against moved into THIS
file with the rest of STEP qa-pipeline.judge, so the plugin re-anchored to the `contract.` seam
that all four qa sections already shared — and applyInjectionToContent groups by
anchor within one namespace only, so the two namespaces inserted separately at
the same point and the live-driving block's position followed the enable order.
Above STEP qa-pipeline.preflight one way, below STEP qa-pipeline.judge the other.

The fix was a seam line of its own in the base command, immediately before the
plugin pair, which now sits AFTER judge-tail. Placement is deterministic and
byte-identical in both enable orders, pinned by L2.2 and L2.10.

So nothing sits between judge-head and judge-tail any more. They are kept apart
only because merging them moves the injection total and the three suites that
pin it, for no behavioural gain. Merge them in a delivery that is already
touching those pins — not as a drive-by.
-->

<!-- section:step-list -->
STEP qa-pipeline.preflight: QA Preflight            → deterministic probes (qa-preflight.cjs a + b); self-gates on the add-qa-setup receipt
STEP qa-pipeline.evidence: QA Evidence             → per SCOPE_DIR: run-NNN, run persisted specs, capture; SKIP when judged-tree is unchanged
STEP qa-pipeline.judge: QA Judgement           → @ux-agent ∥ @qa-agent per SF, merge, write qa-validation-NNN.md
<!-- /section:step-list -->

<!--
MAINTAINER NOTES for section preflight. They live here, outside every section, because a comment inside
a section body is injected into the installed command as-is.

1. The preflight section and the two after it carry the QA validation that used to live in a separate command.

2. There is no "is qa-pipeline enabled" row, and there must not be one. The section only exists in the installed
command when the feature is on, so a probe for it here can only ever report enabled. QA_FEATURE_STATE in the
script output is consumed by the add-qa-setup command, not by this step.

3. The add-qa-setup command interprets rows 8-9 as work-to-do, never a stop. The review command interprets them
as block. The asymmetry is deliberate and unchanged.
-->

<!-- section:preflight -->

---

## STEP qa-pipeline.preflight: QA Preflight (deterministic, cheap)

These steps arrive with the `qa-pipeline` feature, and they **self-gate on the `/add-qa-setup` receipt**,
which decides whether they can run.

**Two gates, two questions, and both must be satisfied.** The feature governs the
whole QA flow — authoring (`add-plan`'s QA spec, `@e2e-agent`), correction, and
the judgement below. Judgement is not the exception: its input is the evidence
`@e2e-agent` authors, so with the feature off there is nothing to judge. The
canonical split between the feature and the `playwright` plugin lives in
`{{skill:add--qa/SKILL.md}}` ("Feature vs plugin").

Load `{{skill:add--qa/SKILL.md}}` (rubric, severity, report schema, numbering,
read-PNG mode) before STEP qa-pipeline.judge. Load `{{skill:add--qa/references/coordinator.md}}`
before STEP qa-pipeline.judge's merge — coordinator-only; do NOT pass it to either judge.

### STEP qa-pipeline.capability-context Capability context

The `playwright` plugin is **optional**. Enabled + MCP connected → live-driving
is available. Otherwise → **degraded mode**: run persisted specs via the runner
and read persisted PNGs. Do NOT stop for a missing plugin. Enabling the plugin
does NOT enable the `qa-pipeline` feature — the split is canonical in
`{{skill:add--qa/SKILL.md}}` ("Feature vs plugin").

### STEP qa-pipeline.phase Phase A — project-level probes

```bash
node .codeadd/scripts/qa-preflight.cjs a
```

Parse the `KEY=STATUS` lines. `missing` and `broken` are distinct diagnoses
(absent vs present-but-non-functional); `not-probed` means a cheaper blocker
short-circuited the row — report it as not probed, never as passing.

| # | Prerequisite | Probe | Severity |
|---|---|---|---|
| 1 | `.codeadd/settings.json` has a parseable `qa` section with `baseUrl` | `QA_CONFIG` | block |
| 2 | `baseUrl` local/throwaway | `QA_BASEURL_LOCAL` | block — refuse production |
| 3 | `baseUrl` reachable — boot it when down | `QA_BASEURL_REACHABLE` | boot first (below); **block** only if boot fails — surface the config `bootHint` |
| 4 | `@playwright/test` functional in the project | `QA_RUNNER` | block |
| 5 | chromium launchable | `QA_CHROMIUM` | block |
| 6 | `qa-project` skill present | `QA_PROJECT_SKILL` | block — it carries the run commands |
| 7 | `playwright` MCP connected | provider MCP listing (not scripted) | **degrade** — read-PNG mode |
| 8 | Receipt = `qa.setup-shape` in `.codeadd/settings.json`, present and readable | `QA_RECEIPT` | **block** — remedy: `{{cmd:add-qa-setup}}` |
| 9 | Receipt `setup-shape` equals shipped `contracts.json` shape | `QA_CONTRACT_MATCH` | **block** — remedy: `{{cmd:add-qa-setup}}` (full re-materialize). Say why from the five rows the preflight prints on `broken`: the QA setup changed in version `QA_CONTRACT_CHANGED_IN` (receipt written by `QA_CONTRACT_RECEIPT_VERSION`), receipt shape `QA_CONTRACT_RECEIPT_SHAPE` against shipped shape `QA_CONTRACT_SHIPPED_SHAPE`; run `QA_CONTRACT_ACTION`. A value of `unknown` is reported as unknown, never guessed |
| 10 | `qa.seed` configured in `.codeadd/settings.json` (`command` set, `env` an array of names) | `QA_SEED` | **block** — remedy: `{{cmd:add-qa-setup}}`. The probe reads configuration only and never runs the seed |

**Row 3 boots before it blocks.** When `QA_BASEURL_REACHABLE` is not `ok` and rows 1, 2 and 6 held, start the app through the `qa-project` Managed App Lifecycle (`bootHint`, boot in the background, wait until ready) and probe `baseUrl` again. The row blocks only if boot fails, and then it surfaces `bootHint`. The app stays up through capture and the judges, so STEP qa-pipeline.capture finds it running and boots nothing of its own.

**The seed runs once per review, after the boot of row 3 and before capture.** With every `block` row clear, run `qa.seed.command` from `.codeadd/settings.json` once and parse its last stdout line per the Seed Output Contract in `{{skill:add--qa/SKILL.md}}`. A non-zero exit, or a last line that does not parse, blocks the QA steps with "run `{{cmd:add-qa-setup}}`" — the review attempts no sign-in. Keep the parsed output (`baseUrl`, `identity`, `data`) and hand it to both judges; STEP qa-pipeline.capture reuses it and does not run the seed again, so every agent judges the state that was captured.

**The preflight owns the app it booted.** Tear it down when the QA steps end — after STEP qa-pipeline.merge-write-per for the last scope, or at once when a `block` row stops the QA steps — and only if the preflight booted it. An app that was already running is never stopped.

Collect ALL rows. Do NOT stop here even on a `block` failure; the user gets
every problem and its remedy at once, after Phase B.

### STEP qa-pipeline.reconcile-qa-scope Reconcile QA scope

The absorbed QA loops over the **in-scope `SCOPE_DIR`s** already resolved by
**STEP add-review.baseline item 4d**, which runs whether or not this feature is enabled.

⛔ **DO NOT re-derive them here.** STEP add-review.report writes `${REVIEW_SCOPE}` into a
mandatory frontmatter field from the ungated body, so the scope cannot belong
to a step that ships conditionally. What this step adds is the reconciliation
with `qa-evidence.cjs`'s per-scope shape, nothing more.

SET `DESIGN_FILE` per `SCOPE_DIR` using the `feature-design` **Location** rule in
`{{skill:add--doc-schemas/references/schemas/feature-design.md}}` (SF-level first,
feature-level fallback) — the same rule STEP add-review.baseline already applies.

### STEP qa-pipeline.phase-b Phase B — feature-scoped probes + consolidated diagnosis

```bash
node .codeadd/scripts/qa-preflight.cjs b "<FEATURE_DIR>" "<spec glob from the qa-project skill>"
```

Resolve the spec glob from the generated `qa-project` skill's conventions —
never guess it; if the skill is absent (row 6 already blocks), pass no glob and
the row reports `not-probed`.

| # | Prerequisite | Probe | Severity |
|---|---|---|---|
| 10 | `about.md` per SF in scope | file read | block — the functional axis has no contract |
| 11 | `DESIGN_FILE` (SF-level, else feature-level — see STEP qa-pipeline.reconcile-qa-scope) | file read | **degrade** — the UX axis cannot run; the functional axis still can |
| 12 | `FEATURE_DIR/_tests/screens.json` | `QA_SCREENS` | block — remedy: `{{cmd:add-qa-setup}}` scaffolds the empty catalog; `/add-plan` fills it. **Unless the feature declares no screen** (no `DESIGN_FILE`, or one with no screen): `/add-plan` writes no catalog then, so QA does not apply — record "no screen declared — QA not applicable" and skip STEP qa-pipeline.evidence and STEP qa-pipeline.judge without a block |
| 13 | `<surface>.qa.spec` persisted | `QA_SPECS` | **degrade** — falls back to STEP qa-pipeline.specs-absent's stopgap |

Emit ONE consolidated preflight report (Phase A + Phase B): every failed row
with its severity and exact remedy, `missing` vs `broken` distinguished,
`not-probed` rows listed as such. The header states this is a **diagnosis**, not
a verdict. Then:

⛔ IF any `block` row failed:
  ⛔ DO NOT proceed to STEP qa-pipeline.evidence or STEP qa-pipeline.judge
  ⛔ DO NOT dispatch the QA judges
  ✅ DO record the diagnosis in `review-NNN.md` and continue to STEP add-review.report — the
     code-review half of this command still produced findings worth reporting

- Only `degrade` rows failed → record each under "Not covered / caveats" for the
  STEP qa-pipeline.judge report and continue.
<!-- /section:preflight -->

<!-- section:evidence -->

---

## STEP qa-pipeline.evidence: QA Evidence (per SCOPE_DIR)

### STEP qa-pipeline.skip-predicate Skip predicate

Evidence capture is the expensive half. Re-run it only when the tree actually
changed since the evidence was captured.

For each `SCOPE_DIR`, read the previous report's `judged-tree` frontmatter field
(`qa-evidence.cjs previous`). Compare it against `REVIEW_TREE_BEFORE` from STEP add-review.baseline.

| Condition | Action |
|-----------|--------|
| No previous report | Capture (STEP qa-pipeline.capture) |
| `judged-tree` absent from the previous report | Capture — a pre-`judged-tree` report cannot answer the question |
| `judged-tree != REVIEW_TREE_BEFORE` | Capture |
| `judged-tree == REVIEW_TREE_BEFORE` | **SKIP capture.** Reuse the previous run's evidence and say so in the report |

### STEP qa-pipeline.capture Capture

**Resolve `run-NNN` FIRST — before any evidence is written.**

```bash
node .codeadd/scripts/qa-evidence.cjs next "${SCOPE_DIR}"
```

Parse `RUN_ID` / `RUN_NUMBER`. It allocates from the union of working
`_tests/run-NNN/` and immutable `_tests/final/run-NNN/` evidence, so a fresh
clone with final evidence cannot reset the counter. This ONE number names every
path below and the STEP qa-pipeline.judge report; STEP qa-pipeline.judge **consumes** it and never recomputes
it. The destination is `SCOPE_DIR/_tests/run-NNN/`.

⛔ NEVER write a new audit under `_tests/final/`, and NEVER invoke
`qa-evidence.cjs promote`. Only `/add-done` promotes a reviewed working run.

Then `node .codeadd/scripts/qa-evidence.cjs previous "${SCOPE_DIR}" "${RUN_ID}"`;
retain `PREVIOUS_REPORT` for the judge dispatch and contract-amendment comparison.
It resolves the immediate numeric predecessor from working plus final evidence,
never a deeper history walk.

Run the surface's `<surface>.qa.spec` via the `qa-project` Managed App Lifecycle
(probe → boot-bg + wait-ready only if the preflight did not already boot it → run → teardown-iff-booted), skipping the lifecycle's Seed step: the preflight already ran the seed once for this review). Collect, all
under the resolved `run-NNN`:

- the functional assertion pass/fail roll-up
- axe-core results (per screen × state × viewport)
- PNGs at `_tests/run-NNN/screenshots/<screen>.<state>.<viewport>.png`
- captured computed styles at `_tests/run-NNN/computed-styles/<screen>.<viewport>.json` — the deterministic conformance input. If the capture did not run, say so and mark those checks `unverifiable` in 10.1; never substitute a visual guess for a measured value.

### STEP qa-pipeline.specs-absent Specs absent

The specs are authored by `@e2e-agent` under this same feature, so reaching this
step means the feature is on and the specs were simply not generated yet.

- Route to `/add-build` to author them — on an epic, `/add-build` writes the specs on the LAST subfeature, so a review of an earlier subfeature reaches this step by design; or
- (plugin ON) fall back to live-drive-from-catalog as a stopgap.

⛔ **There is no feature-off branch here, and there must not be one.** With the
feature off this whole section is absent from the installed command, so a branch
telling the user to enable the feature could never be read by anyone who needed
it. That remedy belongs where a reader can reach it: `{{cmd:add-qa-setup}}`, the
STEP add-review.report gate row, and the canonical statement in `{{skill:add--qa/SKILL.md}}`.

### STEP qa-pipeline.coverage-reconciliation Coverage reconciliation — coordinator-owned, BEFORE dispatch

Extract the expected screen set from `DESIGN_FILE` (the layout tree + the Screens
section), then compare it against the evidence actually captured under `run-NNN`.
Two binding rules:

- a reachable, in-contract screen with no evidence is a `blocker` titled `coverage: <screen> not captured` — not a note;
- `DESIGN_FILE` wins over `_tests/screens.json` when they disagree, and the drift is noted in the report.

Emit a reconciliation table (screen · expected states/viewports · evidence
present · verdict). It is SHARED INPUT — the SAME table goes to BOTH judges.

**Seed coverage.** For every new screen in scope, check the seed output against what the screen needs: an `auth:true` screen needs an `identity`, and a screen that shows records needs the `data` its capture states display. A new screen the seed does not cover is a coverage row in the same table — `seed coverage: <screen> lacks <identity|data>` — with remedy "update the seed in `.codeadd/qa/`" (feature data) or `{{cmd:add-qa-setup}}` (base change).

⛔ Coverage blockers are the COORDINATOR's findings, never a judge's. Neither
judge re-derives coverage; both consume the table as given.
<!-- /section:evidence -->

<!-- section:judge-head -->

---

## STEP qa-pipeline.judge: QA Judgement (per SCOPE_DIR)

### STEP qa-pipeline.dispatch-judges Dispatch the judge pair

**DISPATCH AGENTS: `@ux-agent` (review mode) ∥ `@qa-agent`** (first prompt line: run Domain Skills Bootstrap first) — one pair per SF, PARALLEL, WAIT-ALL. Start each prompt with `Run Domain Skills Bootstrap first: node .codeadd/scripts/feature-skills.cjs --inline "<feature docs dir>"` (fill dir + `SFxx` on epic), never waive.

Split the work strictly by the **Axis ownership** table in
`{{skill:add--qa/SKILL.md}}` — that table is canonical and no axis is judged
twice. Do NOT restate or reinterpret it here.

⛔ `@ux-agent` gets NO a11y and NO deterministic conformance — do not hand it the
axe results or the computed-style JSON. Overlap on those axes makes the STEP qa-pipeline.merge-write-per
dedupe impossible.

Each dispatch passes:

- the resolved paths — `SCOPE_DIR/about.md` and `DESIGN_FILE`;
- the `run-NNN` evidence dirs that judge owns per the table (`@ux-agent` → `screenshots/`; `@qa-agent` → `screenshots/` + `computed-styles/` + axe results + the assertion roll-up + console/network artifacts);
- the STEP qa-pipeline.coverage-reconciliation reconciliation table (identical copy to both) and the seed output the preflight parsed (identical copy to both: `identity` and `data`, env var names only);
- **`RELATED_WORK` from STEP add-review.baseline** — the deliveries that last changed these files, ids with one line each. **Never blank** — `none` when the graph answered and had no match, `NOT VERIFIED` plus the reason when it could not be reached. A judge that does not know a file was rewritten two deliveries ago judges it as though it were new;
- **Domain Skills (verbatim `${FEATURE_SKILLS_AUDIT}`, if not `none`)** — load each listed skill and apply its audit rubric within this judge's owned axes;
- `{{skill:add--qa/SKILL.md}}` — rubric, severity scale, finding schema.

Mode (both judges):

- plugin OFF → read-PNG mode: read the PNGs + DOM/console artifacts the run captured; judge from persisted evidence. No `browser_*` calls.
- plugin ON → read-PNG PLUS live driving (open unscripted states, read console/network interactively, capture extra evidence).

Soft-degrade, evaluated per dispatch INDEPENDENTLY: if `@ux-agent` or `@qa-agent`
is not available in this engine, dispatch a generic subagent with that judge's
directive + the `add--qa` skill. The judged arm still runs where agents don't
build; the deterministic assertion + axe results from STEP qa-pipeline.capture are provider-independent.

⛔ EVERY check has an `unverifiable` outcome. A declared dimension whose
verification method did not run — computed styles not captured, axe absent, a
state never reached — is recorded `unverifiable` WITH THE REASON. Never passing.
Never silently omitted.

**WAIT-ALL before STEP qa-pipeline.merge-write-per.**
<!-- /section:judge-head -->

<!-- section:judge-tail -->

⛔ Both judges are READ-ONLY on the codebase — they judge and report, never fix.
`@qa-agent` carries `disallowedTools` enforcing it. **If EITHER agent edited
code, reject the run** (STEP add-review.gates catches it).

### STEP qa-pipeline.merge-write-per Merge and write the per-scope report

⛔ BEFORE merging, READ `{{skill:add--qa/references/coordinator.md}}` — it carries
the canonical **Merge Rules** (dedupe key, domain precedence, severity,
contradiction) and the **Fix Routing** rules. Coordinator-only; neither judge
received it.

Apply the Merge Rules in the order the reference states. Coverage blockers from
STEP qa-pipeline.coverage-reconciliation enter the merged set as **coordinator** findings and bypass the merge rules
(no judge produced a competing version).

⛔ Silently omitting a contradicted finding is HARD-BANNED — an unresolved
disagreement is itself information the reader needs. Report it once at the LOWER
severity with both positions verbatim.

**Derive routes — coordinator work, NEVER the judges.** For every finding assign
a `route` by the deterministic lookup on `type` + root cause in the coordinator
reference's **Fix Routing** table (there is no confidence score). Then:

- **Citation gate:** a `ux`/`spec-gap` route to `@ux-agent` MISSING its required contract-line citation is **presented, never dispatched** — flag it in the row, do not assign an ordered slot.
- ⛔ Run the reference's **capability validation** before writing. An invalid route is a schema violation — do NOT write the report with it; fix the derivation.

Write `SCOPE_DIR/_tests/run-NNN/qa-validation-NNN.md` per the `qa-validation`
schema, using the `run-NNN` and `PREVIOUS_REPORT` resolved in STEP qa-pipeline.capture. Set:

- `judged-contract` — the `provenance` hash of the `DESIGN_FILE` it judged. If it differs from the previous report's, note *"contract amended since run-NNN"* plus the amended dimensions. A criterion that flipped green ONLY because the contract was amended is not a fix.
- `judged-tree` — `REVIEW_TREE_BEFORE`, the fingerprint of the tree that produced this evidence. STEP qa-pipeline.skip-predicate reads it on the next invocation; without it the skip predicate cannot work.

Copy each curated screenshot into `SCOPE_DIR/_tests/run-NNN/screenshots/`,
preserving `<screen>.<state>.<viewport>.png` names so the report's relative links
resolve.

Then execute the validation gate from `{{skill:add--doc-schemas/SKILL.md}}` for
schema `qa-validation`.

**The per-scope report is not replaced by `review-NNN.md`.** `qa-evidence.cjs
validate`, `working-baseline` and `previous`, and `/add-done`, all depend on
this exact contract. Both documents are written every run.

**QA teardown.** After the last scope is written, stop the app only if the preflight booted it (row 3). Never stop one that was already running.
<!-- /section:judge-tail -->
