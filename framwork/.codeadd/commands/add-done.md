# Branch Completion & Merge

<!-- uses:
- skill: add--doc-schemas
- skill: add--delivery-mode (conditional)
- skill: add--human-interaction (conditional)
- skill: add--doc-schemas/references/add-done-resume-route.md
- skill: add--doc-schemas/references/add-done-recovery-route.md
- skill: add--doc-schemas/references/add-done-hotfix-receipt.md
- skill: add--doc-schemas/references/add-done-epic-validation.md
- skill: add--doc-schemas/references/add-done-promote-qa.md
- skill: add--doc-schemas/references/add-done-ask-route.md
- skill: add--doc-schemas/references/add-done-pr-route.md
- skill: add--doc-schemas/references/delivery-index.md (conditional)
- skill: add--ecosystem
- skill: add--final-report
- skill: add--wiki-maintenance
- command: /add-build
- mention: /add-new
- mention: add--knowledge-discovery
- command: /add-pull-request (conditional)
- command: /add-hotfix
- command: /add-review
- command: /add-wiki
- script: converge-gates.cjs
- script: delivered.cjs (conditional)
- script: doc-gate.cjs
- script: done.cjs
- script: hotfix-gates.cjs (conditional)
- script: qa-evidence.cjs
-->

> **LANG:** Respond in user's native language (detect from input). Tech terms always in English. Short sentences, one idea each; the common word over the rare one; a technical term explained in one line the first time it appears.

Coordinator for branch finalization. Generates the changelog from changeset analysis and auto-merges to main. Same flow for all branch types (feature, hotfix, refactor, chore, docs) — review gate applies to features only.

---

## ⛔⛔⛔ MANDATORY SEQUENTIAL EXECUTION ⛔⛔⛔

**STEPS IN ORDER:**
```
STEP add-done.collect: done.cjs                 -> RUN FIRST (collect context)
STEP add-done.detect-branch: Detect BRANCH_TYPE      -> Validate, capture FEATURE_ID, then route on the probe (2.1, 2.2)
STEP add-done.resolve-dir: Resolve directory       -> From CHANGED_FILES paths
STEP add-done.validate: Validate delivery       -> Review + epic + requirements + build-ledger (feature only), hotfix receipt gate (hotfix only), then the knowledge record (feature AND hotfix)
STEP add-done.promote-qa: Promote QA evidence     -> Exact review baseline -> immutable final snapshots (feature only)
STEP add-done.document: Generate documentation -> Changelog + decisions + wiki + delivery index entry
STEP add-done.preview: Preview                 -> INFORMATIVE ONLY (NO confirmation)
STEP add-done.merge: Execute merge           -> AUTOMATIC after preview
STEP add-done.complete: Completion              -> report the close-out in the shared shape
```

**ABSOLUTE PROHIBITIONS (invariants — per-step gates live in their steps):**

```
IF STATUS=ERROR from script:
  ⛔ DO NOT USE: Write to create any docs
  ⛔ DO NOT USE: Bash for git operations
  ✅ DO: Show error and stop

IF BRANCH_TYPE = unknown:
  ⛔ DO NOT USE: Write to create any docs
  ⛔ DO NOT USE: Bash for git operations
  ✅ DO: Show error and stop

IF BRANCH_TYPE = feature AND QA promotion is unresolved or failed (`QA_PROMOTION_STATUS=skipped` is resolved):
  ⛔ DO NOT USE: Write to create changelog.md
  ⛔ DO NOT USE: Bash for done.cjs --merge
  ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
  ✅ DO: Report the qa-evidence.cjs validation/promotion failure and stop

ALWAYS:
  ⛔ DO NOT USE: Bash for git add/commit/push — `done.cjs` owns every LOCAL git write, through `--merge`, `--commit-push` or `--cleanup`. The ONE exception is the Recovery route (STEP add-done.recovery-route), which runs on `main` where `done.cjs` cannot run at all
  ⛔ DO NOT USE: Bash for git branch -m (NEVER rename branches)
  ⛔ DO NOT: Ask user for merge confirmation (merge is automatic after validations)
  ⛔ DO NOT: Suggest renaming branches to fix unknown type errors -- the branch prefix is intentional
```

---

<!-- slot:agent-mode.interaction fallback="fallbacks/agent-mode.interaction.md" -->
<!-- feature:agent-mode:interaction -->
<!-- /feature:agent-mode:interaction -->
<!-- /slot:agent-mode.interaction -->

---

## STEP add-done.collect: Collect Context (RUN FIRST)

```bash
node .codeadd/scripts/done.cjs
```

**Parse output fields:**

| Field | Mandatory Action |
|-------|-----------------|
| `BRANCH_TYPE` | Route to correct flow (STEP add-done.detect-branch) |
| `FEATURE_NUMBER` | Use for directory resolution |
| `HAS_UNCOMMITTED` | Inform in preview |
| `CHANGED_FILES` | Resolve directory + analyze files |
| `CHANGED_COUNT` | Inform in preview |
| `CHECKOUT` | `primary` or `linked` — read at STEP add-done.local-merge before `--merge` |
| `DIRTY_UNRELATED_COUNT` | Above 0 → STOP, see the block below. `unknown` is not a stop |

`done.cjs` runs from the primary checkout, or from the linked worktree checked out on the feature branch. Only the local route's `--merge` needs the primary checkout.

```
IF DIRTY_UNRELATED_COUNT IS ABOVE 0:
  ⛔ DO NOT: Run any later STEP — the stop is right here, after collect
  ⛔ DO NOT USE: Write on any document
  ⛔ DO NOT: Stage, commit or stash those files yourself
  ✅ DO: List the paths, ask the user to commit or stash them, and WAIT
```

**Stop kind — deciding, in every state.** Whose files they are is not something this command can know.

**IF STATUS=ERROR:** Show error and stop.

---

## STEP add-done.detect-branch: Detect Branch Type and Route

**Parse `BRANCH_TYPE` from script output:**

| BRANCH_TYPE | Description |
|-------------|-------------|
| `feature` | Branch: feature/[NNNN]F-* |
| `hotfix` | Branch: hotfix/[NNNN]H-* |
| `refactor` | Branch: refactor/[NNNN]R-* |
| `chore` | Branch: chore/[NNNN]C-* |
| `docs` | Branch: docs/[NNNN]D-* |
| no ID found | STOP — branch has no `[NNNN][L]` ID, show error, NEVER rename |

All recognized types proceed to STEP add-done.pr-route, which routes, and then to STEP add-done.validate — except the `Closed out` route, which stops there. Feature quality gates apply to `feature` only. Hotfix receipt validation applies to `hotfix` only. Other types skip STEP add-done.promote-qa and continue to STEP add-done.document.


### STEP add-done.pr-route Cross the Two Facts, Then Route

`done.cjs`'s `ROUTE` block already emitted both. **Read them; compute neither.**
Two readers of one tree that derive the same fact separately are two readers that
can disagree, which is the whole reason `converge-gates.cjs` exists.

```
IF ROUTING THIS RUN:
  ⛔ DO NOT USE: Bash for gh pr view — PR_STATE, PR_URL and PR_MERGE_COMMIT are already parsed
  ⛔ DO NOT USE: Read on .codeadd/docs/delivered.jsonl to decide whether an entry exists — INDEX_ENTRY says
  ✅ DO: Route on the probe's values
```

**`MERGED`** is `PR_STATE=merged` when a PR exists, and `MERGED_ON_MAIN=yes`
otherwise. `MERGED_ON_MAIN=unknown` is NOT a merge: it means `origin/<main>`
could not be read, and a route that deletes branches never runs on a guess.

| MERGED | INDEX_ENTRY | Route | What runs |
|---|---|---|---|
| no | `absent` or `no-index` | **Normal** | Everything, as written below |
| no | **`present`** | **Resume** | Every gate runs. STEP add-done.promote-qa's promotion, STEP add-done.complement-changelog, STEP add-done.wiki and STEP add-done.write-delivery-index are SKIPPED. The merge is the only work left |
| yes | `present` | **Closed out** | Report it and STOP. There is nothing to do |
| yes | **`absent`** or `no-index` | **Recovery** | Runs on `main`. Writes the entry and the changelog. Never merges |

**The Resume row is what a refused merge leaves behind, and it is not rare.** A
review thread left unresolved, an approval dismissed by a push, a required check
that went red on the docs commit. Falling through to Normal writes a **second**
entry for one delivery — the exact defect this cross exists to stop.

**The Closed out row is what makes a second run on the same branch safe.** Every
gate below would still pass, and without the row the command would write that
second entry itself.

### STEP add-done.local-route Which Merge Route, and Why the Record Exists

Truth on the forge outranks the record. The record's only job is telling
*declined* apart from *never asked* — two states that both look like "no PR".

| `PR_STATE` | `PUBLISH_RECORD` | Route |
|---|---|---|
| `open` | anything | **PR route.** A PR that exists IS the route, whatever the ledger says |
| `none` | `declined` | **Local route.** The operator chose it |
| `none` | `on-main` or `no-gh` | **Local route.** No PR was ever possible |
| `none` | `none` | **ASK.** Nobody was asked, so ask now |
| `none` | `pr-opened` or `pr-updated` | **ASK**, and report it — the PR was closed or deleted after the build recorded it |
| `closed` | anything | **ASK**, and report that the PR was closed unmerged |
| `no-gh` | anything | **Local route**, and say in the report that `gh` was unavailable |

```
IF PR_STATE IS no-gh:
  ⛔ DO NOT: Take the PR route in any combination
  ⛔ DO NOT: Report the absence of gh as a failure — it is a probe value
  ✅ DO: Take the local route and name the reason in the final report
```

### STEP add-done.resume-route The Resume Route — written, pushed, merge refused

On **Resume** (from STEP add-done.pr-route), read `{{skill:add--doc-schemas/references/add-done-resume-route.md}}` now and follow it.

### STEP add-done.recovery-route The Recovery Route — merged, never indexed

On **Recovery** (never merges), read `{{skill:add--doc-schemas/references/add-done-recovery-route.md}}` now and follow it.

---

## STEP add-done.resolve-dir: Resolve Directory from CHANGED_FILES

**DO NOT USE Glob first.** Extract directory from CHANGED_FILES paths:

- **feature / hotfix / refactor / chore / docs:** Find path matching `.codeadd/docs/features/[NNNN][L]-*/` in CHANGED_FILES. Extract the directory part.
  - Example: `.codeadd/docs/features/0007F-calendar-view/iterations.md` -> DIR = `.codeadd/docs/features/0007F-calendar-view`

**Docs live on `codeadd-docs`, not in the code diff, so CHANGED_FILES may carry no docs path. Then:** Use Glob `.codeadd/docs/features/[0-9][0-9][0-9][0-9][A-Z]-*/`.

**IF directory not resolved:** Show error. DO NOT proceed to merge.

---

## STEP add-done.validate: Validate Delivery

**Preflight (FEATURE BRANCHES ONLY) — run once, before STEP add-done.quality-gate-verification–STEP add-done.validate-coverage:**

```bash
node .codeadd/scripts/converge-gates.cjs "${DIR}"
```

**SKIP this call entirely if `BRANCH_TYPE` ≠ `feature`.** Parse `GATE_REVIEW`, `GATE_QA_BASELINE`, `GATE_EPIC`, `GATE_COVERAGE`, `GATE_LEDGER`, `REVIEW_PATH`, `REVIEW_SOURCE`, `QA_FEATURE_STATE`, `BASELINE`, `WORKING_BASELINE`, `EPIC_PENDING`, `COVERAGE_UNCOVERED`, `GATE_REVIEW_DETAIL`, `GATE_QA_BASELINE_DETAIL`, `GATE_EPIC_DETAIL`, `GATE_COVERAGE_DETAIL`, and `GATE_LEDGER_DETAIL` from its output. **These fields are the sole source of truth for whether STEP add-done.quality-gate-verification, STEP add-done.validate-epic-md, STEP add-done.validate-coverage and STEP add-done.validate-build-ledger pass.** The script computes FIVE gates; every one of them is read below. DO NOT re-derive a verdict by reading `review-NNN.md`, `epic.md`, `plan.md` or `build-ledger.md` and counting/parsing them yourself — that restates the gate the script exists to own.

### STEP add-done.quality-gate-verification Quality Gate Verification (FEATURE BRANCHES ONLY)

**SKIP this substep entirely if `BRANCH_TYPE` ≠ `feature`.** Hotfix/refactor/chore/docs branches are not gated here.

**`/add-review` is optional.** `REVIEW_SOURCE` says which verdict the gate read — most recent wins:
`build` is `/add-build`'s `Final review:` line, `review` is the highest `review-NNN.md`, `none` is
neither. **GATE CHECK (feature only): `GATE_REVIEW` must be `ok` AND `GATE_QA_BASELINE` must be `ok`
or `skipped`.**

1. IF `GATE_REVIEW=missing` (`REVIEW_SOURCE=none`): the build never wrote its final review → BLOCKED.
   Print the complete line `/add-build ${FEATURE_ID}` — it resumes into its final review.
2. IF `REVIEW_SOURCE=build` and `GATE_REVIEW=broken`: print `GATE_REVIEW_DETAIL` whole — the
   `blocked N` verdict and every blocker suggestion, each a ready-to-paste command → BLOCKED. ⛔ Never
   open `build-ledger.md` to read them yourself; the detail carries them.
3. IF `REVIEW_SOURCE=review` and `GATE_REVIEW=broken` or `not-probed`: show `GATE_REVIEW_DETAIL` (the
   table of BLOCKED gates it names) → BLOCKED.
4. IF `GATE_REVIEW=ok`: take `BASELINE` from the preflight output verbatim and store it as
   `QA_BASELINE` for STEP add-done.promote-qa.
5. IF `GATE_QA_BASELINE=skipped` (`REVIEW_SOURCE=build`, `BASELINE=none`): no working QA run exists, so there is nothing to judge or promote.
   Resolve `QA_FEATURE_STATE`, the `qa-pipeline` feature — `true` is enabled; `false`, `unset` and `no-manifest` are disabled,
   the feature's default. **Disabled → proceed. Enabled → STOP — deciding, in every state:** "QA was
   not judged for this feature — close it out without a QA judgement? Working QA evidence left in
   `_tests/` will not be promoted to `_tests/final/`." Yes → proceed with `BASELINE=none`.
   No → print `/add-review ${FEATURE_ID}` and STOP — the review runs QA and creates the run.
   **Whenever this branch proceeds, set `QA_PROMOTION_STATUS=skipped`.** There is no working evidence, so
   there is no baseline to validate it against: STEP add-done.promote-qa runs neither
   `validate` nor `promote` on this path.
6. IF `GATE_QA_BASELINE` is `missing`, `broken`, or `not-probed`: show `GATE_QA_BASELINE_DETAIL` →
   BLOCKED. `missing` means the review carries no `> **QA baseline:**` line; `broken` means
   `qa-evidence.cjs validate` rejected the newest working run — its report is missing or invalid, or the
   baseline line is malformed or names other scopes. A baseline that only moved to a newer run with a valid
   report is NOT `broken`. Both send the user to `/add-review ${FEATURE_ID}` — never
   author, repair, or guess a baseline here.
7. IF `GATE_QA_BASELINE=ok`: proceed. A baseline that advanced past the review's line (its detail says
   `advanced from`) is not a block: `BASELINE` from the preflight is the newest working run, and it is what
   STEP add-done.promote-qa promotes.

⛔ **Reading `GATE_QA_BASELINE` is MANDATORY.** The preflight emits it and it is the gate whose silent loss let a feature whose evidence no longer matched its review reach the merge. Ignoring a computed gate is worse than never computing it.

**This is the EARLY, read-only check, NOT a replacement for STEP add-done.promote-qa.** The preflight's own `qa-evidence.cjs validate` runs read-only and proves nothing about promotion; STEP add-done.promote-qa STILL runs `qa-evidence.cjs validate` again immediately before `promote`, and that second run remains the one that gates finalization — except when `QA_PROMOTION_STATUS=skipped` (branch 5, or STEP add-done.promote-qa when `BASELINE=none` and `WORKING_BASELINE=none`), where the STEP runs neither call.

`GATE_REVIEW` not `ok`, or `GATE_QA_BASELINE` neither `ok` nor `skipped` → **BLOCKED**. Never infer a baseline or compare dates. STEP add-done.promote-qa performs the exact filesystem equality and promotion checks through `qa-evidence.cjs`.

**IF BLOCKED:**
- ⛔ DO NOT USE: Write to create changelog.md
- ⛔ DO NOT USE: Bash for done.cjs --merge
- ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
- ✅ DO: Show blocked gates and the complete command that clears each one

**NOTE:** Done does NOT re-run product validations. It reads `converge-gates.cjs`'s verdict — the build's or the review's — and lets the deterministic lifecycle script prove its QA baseline still matches the working evidence.

### STEP add-done.hotfix-review-receipt Hotfix Review Receipt (HOTFIX BRANCHES ONLY)

SKIP if `BRANCH_TYPE` ≠ `hotfix`. On `hotfix`, read `{{skill:add--doc-schemas/references/add-done-hotfix-receipt.md}}` now and follow it.

---

### STEP add-done.validate-epic-md Validate Epic.md (FEATURE BRANCHES ONLY)

SKIP if `BRANCH_TYPE` ≠ `feature`. If `GATE_EPIC=ok`, proceed. Otherwise read `{{skill:add--doc-schemas/references/add-done-epic-validation.md}}` now and follow it.

---

### STEP add-done.validate-coverage Validate Requirements Coverage (FEATURE BRANCHES ONLY)

**SKIP if `BRANCH_TYPE` ≠ `feature`.**

**GATE CHECK (feature only): `GATE_COVERAGE` must be `ok`.**

**IF `GATE_COVERAGE` is `missing`, `broken`, or `not-probed`:**

```
Uncovered Requirements!

${COVERAGE_UNCOVERED} requirement(s) without coverage.
Which ones: see the coverage table in ${DIR}/plan.md — every row whose
Covered? cell is not YES / EXCLUDED / N/A.

Options:
1. Implement missing: /add-build
2. Exclude from scope: edit plan.md
```

`COVERAGE_UNCOVERED` is a COUNT, not a list of RF/RN ids. Never print it where ids are expected; `plan.md`'s coverage table is the only place the ids exist. **IF `GATE_COVERAGE=missing`** the count is meaningless — show `GATE_COVERAGE_DETAIL` instead (there is no `plan.md` to point the user at) and still BLOCK.

**IF UNCOVERED:**
- ⛔ DO NOT USE: Write to create changelog.md
- ⛔ DO NOT USE: Bash for done.cjs --merge
- ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
- ✅ DO: Show uncovered requirements and STOP

**IF `GATE_COVERAGE=ok`:** Proceed normally.

---

### STEP add-done.validate-build-ledger Validate the Build Ledger (FEATURE BRANCHES ONLY)

**SKIP if `BRANCH_TYPE` ≠ `feature`.**

**GATE CHECK (feature only): `GATE_LEDGER` must be `ok`.**

This is the only gate that asks whether the build **happened**. STEP add-done.quality-gate-verification asks whether
the delivery was graded, STEP add-done.validate-coverage reads a table written at plan time, and STEP add-done.validate-epic-md returns
`ok` unconditionally on a feature with no `epic.md`. **Unwritten code breaks no
test**, so a `/add-build` run that stopped halfway passes every check above and
merges as fully delivered.

**IF `GATE_LEDGER` is `missing`, `broken`, or `not-probed`:**

```
Build Not Finished!

${GATE_LEDGER_DETAIL}

Run /add-build to finish the remaining task(s).
```

`GATE_LEDGER_DETAIL` already names the task ids with no `complete` line, capped
at ten plus a `+N more` overflow — print it as it comes. `missing` means the
scope declares Execution tasks and carries no `build-ledger.md` at all, and its
detail names the path it looked for.

**IF BLOCKED:**
- ⛔ DO NOT USE: Write to create changelog.md
- ⛔ DO NOT USE: Bash for done.cjs --merge
- ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
- ✅ DO: Show the unfinished tasks and STOP

```
IF GATE_LEDGER IS NOT ok:
  ⛔ DO NOT USE: Read on build-ledger.md to count the `complete` lines yourself
  ⛔ DO NOT USE: Read on tasks.md to decide which tasks were owed
  ✅ DO: Print GATE_LEDGER_DETAIL and STOP — re-deriving the verdict restates
         the gate `converge-gates.cjs` exists to own, and the two answers can
         disagree
```

**A feature with no `tasks.md` in scope reports `ok`**, with its reason in the
detail. That is not a hole: outside TASKS MODE the ledger's lines are keyed by
area name rather than task id, so there is nothing to cross-reference. It is the
same rule STEP add-done.validate-coverage applies to an absent coverage table.

**IF `GATE_LEDGER=ok`:** Proceed normally.

---

### STEP add-done.validate-knowledge-record Validate the Knowledge Record (FEATURE AND HOTFIX BRANCHES)

**GATE CHECK: `${DIR}/about.md` must have a non-empty `## TL;DR` and at least one `## Relations` line (`- <type> [[<id>]]` or `None`).**

Run `doc-gate.cjs`:

```bash
node .codeadd/scripts/doc-gate.cjs --knowledge-record "${DIR}/about.md"
```

**IF `KNOWLEDGE_RECORD=broken` (missing/unreadable `about.md`, or empty/missing `## TL;DR` or `## Relations`) → BLOCKED:**
- ⛔ DO NOT USE: Write to create changelog.md
- ⛔ DO NOT USE: Bash for done.cjs --merge
- ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
- ⛔ DO NOT: Write the missing half yourself — `/add-new` and `/add-hotfix` own `## Relations`
- ✅ DO: Name what failed (`DETAIL`, `TLDR` / `RELATIONS`), show `${DIR}/about.md`, and report BLOCKED

---

## STEP add-done.promote-qa: Validate and Promote Reviewed QA Evidence

**SKIP this STEP entirely if `BRANCH_TYPE` is not `feature`.** Set `QA_PROMOTION_STATUS=skipped` and continue to STEP add-done.document.

**SKIP this STEP's calls too** — set `QA_PROMOTION_STATUS=skipped`, run neither `validate` nor `promote`, and continue to STEP add-done.document — when STEP add-done.validate branch 5 set `QA_PROMOTION_STATUS=skipped` (`GATE_QA_BASELINE=skipped`), OR when `BASELINE=none` and `WORKING_BASELINE=none` from `converge-gates.cjs` (no working QA run exists). Do NOT skip when `BASELINE=none` and `WORKING_BASELINE` is not `none` (a leftover working run exists): read the chapter so `qa-evidence.cjs validate` fails.

Otherwise read `{{skill:add--doc-schemas/references/add-done-promote-qa.md}}` now and follow it.

---

## STEP add-done.document: Generate Changelog and Documentation

### STEP add-done.load-feature-context Load Feature Context (BEFORE analyzing files)

**Read `${DIR}/about.md`.** Extract: Objective, Scope (Included/Excluded), Business Rules, Technical Decisions, Acceptance Criteria.

**Read `${DIR}/iterations.jsonl`.** Parse JSONL format: Each line is `{"ts":"...","agent":"...","type":"...","slug":"...","what":"...","files":["..."]}`.

**Build:**
- `HISTORY_FILES` = union of all `files` arrays across JSONL entries
- `ITERATION_MAP` = {entry1: {slug, type, what, files}, entry2: ...} (ordered by `ts`)

---

### STEP add-done.intelligent-file-analysis Intelligent File Analysis

**Classify each file in CHANGED_FILES:**

| Check | Action |
|-------|--------|
| In `HISTORY_FILES`? | Expected -- identify which iteration |
| NOT in `HISTORY_FILES`? | Potential out-of-scope |

**Priority classification:**
- **HIGH** — services, usecases, handlers, controllers, repositories, hooks, stores, validators, pages, components
- **MEDIUM** — types, interfaces, utils, helpers, config, tests
- **LOW** — models, entities, dtos, migrations, constants, enums, styles

**For each HIGH priority file:** describe (~10 words), map to iteration (I{n} or "out-of-scope"), list main methods/functions.

**Detect out-of-scope:** HIGH/MEDIUM files NOT in HISTORY_FILES and NOT in original scope -> register reason (dependency | improvement | discovery) -> include in "Out of Scope" changelog section.

---

### STEP add-done.complement-changelog Generate or Complement the Changelog (schema: changelog)

```
IF 2.1 ROUTED THIS RUN TO **Resume**:
  ⛔ DO NOT: Run this sub-step — it already ran, and its output is committed on the branch
  ✅ DO: Say it was skipped, and why, in STEP add-done.complete
```


**The path, the one-per-delivery rule and the per-part complement table are owned
by the `changelog` schema in `{{skill:add--doc-schemas/SKILL.md}}`.** Read it rather
than deciding here — it was declared in three places and they disagreed.

```bash
CHANGELOG="${DIR}/changelog.md"   # resolved per the schema's Location rule
[ -f "$CHANGELOG" ] && echo "CHANGELOG_EXISTS — complementing in place"
```

**If it already exists, COMPLEMENT it.** `/add-pull-request` STEP add-done.resolve-dir writes
it when a PR opens mid-build, and everything delivered after that moment is
missing from it until this step adds it.

```
IF ${DIR}/changelog.md ALREADY EXISTS:
  ⛔ DO NOT: Skip the narrative — a skip leaves the state the FIRST writer produced
  ⛔ DO NOT USE: Bash for status.cjs next-id CHG — the id it already carries is the id
  ⛔ DO NOT: Rewrite id:, created:, type: or related:
  ✅ DO: Apply the schema's complement table, part by part, and bump updated:
```

⛔ **Skipping is not idempotency.** It leaves whatever the first run produced,
which is only correct if nothing changed since — and something did, or this run
would not be here.

**If it does NOT exist:**

EXECUTE schema `changelog` from `{{skill:add--doc-schemas/SKILL.md}}`.

**Allocate changelog ID:**

```bash
node .codeadd/scripts/status.cjs next-id CHG
```

Output: `CHG[NNNN]`. Use in frontmatter. `related:` MUST reference the closed `[NNNN]F` or `[NNNN]H`. Extractive only.

**AFTER writing the changelog, generate Quick Ref** (metadata, appended as extractive JSON block, not inline doc structure):

1. Read about.md → extract domain (1-3 words) + keywords (3-7 words)
2. Read iterations.jsonl → extract touched directories (unique parent dirs)
3. Read discovery.md section "Identified Patterns" → extract patterns
4. Replace placeholders in the "## Quick Ref" block with real data

**Quick Ref rules:**
- `id`: Feature ID (e.g., `F0012`)
- `domain`: 1-3 words inferred from about.md
- `touched`: Unique parent dirs (e.g., `["src/metrics/","src/events/"]`)
- `patterns`: Architectural patterns (e.g., `["event-driven","decorator"]`)
- `keywords`: 3-7 domain keywords

**IF discovery.md has no "Identified Patterns" section:** infer patterns from the narrative changelog.

**QA trail (IF STEP add-done.promote-qa emitted any `FINAL_REPORT`, for new AND existing changelogs):** upsert one `## QA Evidence` section citing every promoted per-scope final snapshot — scope, `run-NNN`, permanent `_tests/final/run-NNN/` path, report date, and severity counts. Replace that section on rerun rather than appending a duplicate. Extractive only: consume the metadata emitted by `qa-evidence.cjs promote` and preserve open findings as audit history.

---

### STEP add-done.validation-gate Validation Gate

Execute the validation gate from `{{skill:add--doc-schemas/SKILL.md}}` for schema `changelog`.

⛔ DO NOT skip. DO NOT proceed until gate returns `PASS`.

---

### STEP add-done.update-about-md Update about.md (IF out-of-scope detected)

IF out-of-scope detected, append to about.md:

```markdown
---

## Addendum: Additional Deliveries

| Delivery | Description | Justification |
|----------|-------------|---------------|

**Impact:** [1 line]
```

---

### STEP add-done.consolidate-decisions-jsonl Consolidate decisions.jsonl

Append feature-level `decisions.jsonl` entries into the project-central `.codeadd/docs/decisions.jsonl`, deduplicating by `ts`.

```bash
node .codeadd/scripts/done.cjs --consolidate-decisions "${DIR}"
```

---

### STEP add-done.wiki Update Project Wiki (best-effort, non-blocking)

```
IF 2.1 ROUTED THIS RUN TO **Resume**:
  ⛔ DO NOT: Run this sub-step — it already ran, and its output is committed on the branch
  ✅ DO: Say it was skipped, and why, in STEP add-done.complete
```


**IF `.codeadd/wiki/index.md` exists:**

Load skill `{{skill:add--wiki-maintenance/SKILL.md}}` and execute its update discipline. Evidence = `CHANGED_FILES` from `done.cjs` (STEP add-done.collect) + the feature context already loaded in this session (about.md from STEP add-done.load-feature-context, the changelog just generated in STEP add-done.complement-changelog).

Wiki edits stay in the working tree — do NOT commit them here. `done.cjs --merge` (STEP add-done.merge) commits the wiki edits with the code; the changelog goes to `codeadd-docs`. Report pages touched (or explicit no-op "wiki already current") in the final summary after merge.

**ELSE:** Skip silently — no wiki step runs. Add ONE line to the final summary after merge: "Project wiki not found — run /add-wiki to generate the knowledge base."

**NEVER block the close flow on wiki failures.** If the update fails or is inconclusive, note it in the final summary and continue to STEP add-done.preview.

⛔ DO NOT USE: Bash for git operations in this substep — wiki edits are plain file edits; `done.cjs --merge` owns the commit.

---

### STEP add-done.rebuild-docs-knowledge Rebuild the Docs Knowledge Index (best-effort, non-blocking)

The changelog, the `about.md` edits and the wiki pages have all landed. Rebuild
the index so the next command's discovery step sees this delivery:

⛔ **The two calls below name their action on purpose, and stay that way.** Every
other MCP call in the product layer states a question and lets
`{{skill:add--knowledge-discovery/SKILL.md}}` resolve it, because a question can
have several right answers and a pinned call holds the run to one. These two are
**operations, not questions**: there is exactly one way to rebuild an index and
exactly one call that returns the unresolved list, so naming it removes no
choice. Do not rewrite them into questions.

```bash
npx codeadd mcp --corpus=docs --action=reindex
```

It prints a JSON report carrying the node and edge counts, the skipped count and
the **number** of unresolved ids.

**When that number is not zero, ask for the list — `reindex` reports a count and
only `stats` returns the ids:**

```bash
npx codeadd mcp --corpus=docs --action=stats
```

Its `unresolved` array is `{from, to}` pairs: a relation naming a document that
does not exist. Carry the list to STEP add-done.complete and show it there. They are the user's
to fix, and this command never edits a relation to make one go away.

⛔ **NON-BLOCKING, like the wiki update above it.** A project whose `npx` cannot
reach the package offline still merges; the index is a rebuildable cache of the
user's own markdown and the next run regenerates it. Never block a merge on a
cache.

**One-shot, not the MCP server.** The verbs answer from the CLI with no MCP
configured, which is what this step needs: one answer, no client, no JSON-RPC to
a subprocess spawned for a single call.

---

### STEP add-done.write-delivery-index Write the Delivery Index Entry

```
IF 2.1 ROUTED THIS RUN TO **Resume**:
  ⛔ DO NOT: Run this sub-step — it already ran, and its output is committed on the branch
  ✅ DO: Say it was skipped, and why, in STEP add-done.complete
```


Record what this branch delivered in `.codeadd/docs/delivered.jsonl`, the per-project delivery index. `delivered.cjs` is its only writer; nothing here edits the file directly. The entry is authored HERE, in the docs worktree (`.codeadd/docs/`, the `codeadd-docs` branch). `done.cjs --merge` (STEP add-done.merge) commits and pushes `codeadd-docs` and records `code_sha` and `pr` on the entry; the code branch carries none of it.

Load `{{skill:add--doc-schemas/references/delivery-index.md}}` for the record shape, the `{what, at, find}` anchor and the hard bans. Do not restate them here; the reference is the contract.

```
IF BRANCH_TYPE = docs:
  ⛔ DO NOT USE: Bash for delivered.cjs write
  ✅ DO: Skip STEP add-done.write-delivery-index entirely, set INDEX_ENTRY=none, continue to STEP add-done.preview

IF THE ENTRY HAS NOT BEEN WRITTEN OR EXPLICITLY SKIPPED:
  ⛔ DO NOT: Proceed to STEP add-done.preview
  ✅ DO: Complete STEP add-done.write-delivery-index, or record why it wrote nothing
```

**6.8.1 — Resolve which entry this branch belongs to.**

| BRANCH_TYPE | Entry |
|---|---|
| `feature` | A new entry under this branch's `FEATURE_ID` |
| `hotfix` / `refactor` / `chore` | Resolved by the match below — never by asking |
| `docs` | None. No source surface changed |

For hotfix, refactor and chore, run the report-only verify FIRST, then match:

```bash
node .codeadd/scripts/delivered.cjs verify
```

Verify first because an item that has already moved carries a stale `at`; a branch touching its *current* location would intersect nothing and silently get no line. Then, for every existing entry, match an item when **the branch's diff touches a hunk containing that item's `find` string** — not merely when it touches the same file — **or** when the branch renames the item's `at` file by path. Both clauses exist, for opposite failure modes: hunk-matching alone misses a pure rename (`R100`, zero hunks), and path-matching alone attributes every change in a shared routes or schema file to every entry with an item in it.

Every entry with at least one matched item gets a new line carrying this branch's commit. **No match anywhere** means the branch created new surface rather than changing existing surface, so it gets its own entry under its own `[NNNN][L]` id.

**6.8.2 — Select the items. This is a shape filter, not a judgement.** Two runs over one diff must produce one list. Derive from the HIGH-priority files already described in STEP add-done.intelligent-file-analysis, plus `tasks.md` when it exists — its absence is routine on hotfix, refactor and chore branches, and items then come from the diff plus `about.md` and the commit messages.

| Include | Exclude |
|---|---|
| A route or endpoint path | A file that only gained an import or an export line |
| A table, collection or migration name | A config key, env var or dependency bump |
| A screen, route or exported component | An internal helper, type or private function |
| A CLI command, flag or feature name | A test file |
| A public function others call across a module boundary | Anything whose name does not appear outside its own file |

The last exclusion is the general rule the others are instances of: **if nothing outside the defining file names it, no document will cite it**, and it does not belong in an index built to stop miscitation.

**More than five survive the filter:** keep the five whose `find` strings are most specific and record how many were dropped, for STEP add-done.preview to show. Never truncate silently — the overflow is exactly the signal that the feature was too big.

**6.8.3 — Take each `find` from the item's own identifier**, never from a description: `oauth_tokens`, `/auth/google`, `LoginGoogle`. One contiguous token, byte-exact. `POST /auth/google` is a `what`, not a `find`.

**6.8.4 — Write it.** Compose the record and pass it on stdin. The script generates `v` and `ts`; supply everything else. `commits` comes from a read-only `git log --format=%h` over the branch's own commits.

```bash
node .codeadd/scripts/delivered.cjs write < "$RECORD_FILE"
```

Parse `ENTRY`, `CREATED`, `LINES` and every `LOOSE` line for STEP add-done.preview. Set `INDEX_ENTRY` to the composed record so STEP add-done.preview can render it in full.

```
IF delivered.cjs EXITS 2 WITH REFUSED=find-absent OR REFUSED=find-over-matched:
  ⛔ DO NOT: Retry with the same find string
  ⛔ DO NOT: Drop the item to make the write pass
  ✅ DO: Pick a more specific identifier for that item and write again

IF delivered.cjs EXITS 2 WITH ANY OTHER REFUSED= VALUE:
  ⛔ DO NOT USE: Bash for done.cjs --merge
  ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
  ✅ DO: Show the REFUSED value and the record, and stop — the record breaks a hard ban

IF delivered.cjs EXITS 1:
  ⛔ DO NOT USE: Bash for done.cjs --merge
  ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
  ✅ DO: Show the write error and stop — the filesystem refused the entry
```

⛔ DO NOT USE: Bash for git add/commit/push in this substep. **`done.cjs` owns every LOCAL git write on both routes**, exactly as it does for the changelog and the wiki.

<!-- slot:docs-pruning.prune owner="add-done" fallback="fallbacks/empty.md" -->
<!-- feature:docs-pruning:prune -->
<!-- /feature:docs-pruning:prune -->
<!-- /slot:docs-pruning.prune -->

---

## STEP add-done.preview: Preview (INFORMATIVE ONLY)

Show a preview with: branch type, ID, summary, file count, top HIGH priority files, out-of-scope indicator (if any), and each permanent final snapshot emitted by STEP add-done.promote-qa with its scope, path, and severity counts (`run-NNN · Blocker N / Major N / Minor N / Polish N`) read from its `## Summary`. Extractive only: the QA judgement is an audit, so unresolved findings are DISPLAYED, never gated on and never re-judged here.

**Render the delivery index entry from STEP add-done.write-delivery-index (`INDEX_ENTRY`) IN FULL** — its `name`, its `words`, and **every** item with its `what`, its `at` and its `find` string. Not a count, not a summary: the user is seeing this list for the only time before it is committed, and a `find` they can read is a `find` they can notice is wrong. Add, when STEP add-done.write-delivery-index emitted them: every `LOOSE` string, labelled as loosely anchored, and how many items the five-item cap dropped.

`INDEX_ENTRY=none` (a `docs` branch) prints one line saying no entry was owed. A refused write never reaches here — STEP add-done.write-delivery-index stops.

⛔ **On the Resume route STEP add-done.write-delivery-index did not run, so there is nothing in hand to render.** Read the entry back from `.codeadd/docs/delivered.jsonl` — it is already committed on `codeadd-docs` — and print THAT, labelled as the entry a previous run wrote. Never re-compose one: a second composition is how two lines for one delivery get written, which is the defect 2.1 exists to stop.

```
IF RENDERING THE ENTRY:
  ⛔ DO NOT: Ask the user to approve, confirm or edit the item list
  ⛔ DO NOT: Re-select items or rewrite a find string here
  ✅ DO: Print it and continue — a wrong entry is corrected by appending a new line, which is what the format is for
```

**DO NOT ask for confirmation. Proceed directly to STEP add-done.merge.**

---

## STEP add-done.merge: Execute Merge (AUTOMATIC)

**Execute immediately after STEP add-done.preview, on the route STEP add-done.local-route chose.** All three of STEP add-done.local-route's
outcomes land here, including the one that asks.

⛔ **This command runs no per-file post-merge check, and that is deliberate.** `done.cjs`'s
`do_cleanup` — called by both routes below, directly at STEP add-done.pr-merge and through `--merge` at STEP add-done.local-merge — proves the
merge two ways: a fetch, then `git merge-base --is-ancestor` against the merge commit. Nothing here
re-opens the merged files to prove they match what was pushed. This project's own internal development
tooling runs a close-out with exactly the same two checks and no more, for the same reason: a
successful merge cannot exist without the delivered files existing, so a third, per-file check would
only spend a git call re-proving what the merge already guarantees. This is a recorded parity gap, not
an omission to close.

### STEP add-done.ask-branch-stop The ASK Branch [STOP]

Taken ONLY when STEP add-done.local-route chose **ASK**: read `{{skill:add--doc-schemas/references/add-done-ask-route.md}}` now and follow it.

### STEP add-done.pr-merge The PR Route

Taken ONLY when `PR_STATE=open`: read `{{skill:add--doc-schemas/references/add-done-pr-route.md}}` now and follow it.

### STEP add-done.local-merge The Local Route

Taken when STEP add-done.local-route chose **Local route** (`PR_STATE` is `none` with a `declined`, `on-main` or
`no-gh` record, or `gh` is unavailable), or when the ASK branch answered **Merge locally**.

```
IF CHECKOUT IS linked:
  ⛔ DO NOT USE: Bash for done.cjs --merge
  ✅ DO: Say the local squash needs the primary checkout (it checks out main), offer the PR route ({{cmd:add-pull-request}}) or a re-run from the primary checkout, and STOP
```

```bash
node .codeadd/scripts/done.cjs --merge
```

`done.cjs --merge` runs the whole local sequence: commit-push, the push dry-run, the squash, the push to main, then `--cleanup`. Two of its outcomes are NOT success and each has an answer:

| It reports | Meaning | Do |
|---|---|---|
| `PUSH_MAIN=REFUSED`, exit 1 | `main` refuses a push — protection, a stale local main, or auth | Report it verbatim. Nothing local was written. Suggest the PR route: `{{cmd:add-pull-request}}`, then re-run |
| `CLEANUP=SKIPPED` with `CHECK=1` or `CHECK=2`, exit 0 | The merge LANDED; the post-merge proof failed, so nothing was deleted | Continue to STEP add-done.complete and report the branch left behind, naming the check. This is not a failed delivery |
| `DIRTY_UNRELATED=<path>` lines, exit 1 | Files outside this delivery are uncommitted; nothing was staged | Report the list and STOP — the user commits or stashes them, then re-runs |
| `DOCS_PUSH=rejected`, `offline` or `failed` | The code merge LANDED; `codeadd-docs` did not reach the remote | Report the `DOCS_PUSH=` line and that the docs stay local until the next push. Not a stop, not a failed delivery |

On success it also commits and pushes `codeadd-docs` — it prints `DOCS_GUARD=`, `DOCS_COMMIT=` and `DOCS_PUSH=` lines; report the `DOCS_PUSH=` line in STEP add-done.complete.

On success it also handles: It also deletes all `checkpoint/*` tags for the feature (local + remote) — `/add-build`'s Checkpoint Sequence creates each one on the checkpoint commit at a subfeature boundary, and only on an epic. `/add-build` commits per task otherwise — one per `tasks.md` task, or one per area dispatch outside TASKS MODE — so the branch reaching this step normally carries a history, not a single dirty tree; `done.cjs --merge` commits whatever is still pending on top of it. Tag creation is scoped to that Checkpoint Sequence, not to every commit `/add-build` makes.

⛔ DO NOT USE Bash for git add/commit/push manually. **`done.cjs` owns every
LOCAL git write on both routes** — the PR route calls its `--commit-push` and
`--cleanup` modes rather than doing that work itself. `gh pr merge` is not a
local git write: it asks the forge to merge, and touches no ref here. That is
why it is the one call this command makes directly.

<!-- slot:gitnexus.graph-reindex owner="add-done" fallback="fallbacks/empty.md" -->
<!-- plugin:gitnexus:graph-reindex -->
<!-- /plugin:gitnexus:graph-reindex -->
<!-- /slot:gitnexus.graph-reindex -->

**After merge, carry this into STEP add-done.complete — do NOT print it here:**
- Wiki result from STEP add-done.wiki — pages touched, explicit no-op, or the "wiki not found" suggestion.
- **Which evidence the gate accepted, and why** — the PR's checks on a named SHA, or the local route with the reason no PR was available.

**Resolve the next activity here, state it at STEP add-done.complete:**
READ skill `add--ecosystem` Main Flows section. Resolve whether the user stated a next goal for this work FIRST — a merged branch carries none of its own, and branch type alone says only what shipped. Then use the branch type and epic status. ⛔ DO NOT print it at this step — the report comes first and STEP add-done.complete owns it.

---

## STEP add-done.complete: Completion

**LOAD `{{skill:add--final-report/SKILL.md}}`.** It owns the seven blocks, the banned phrasings and
the self-check. Emit the report FIRST — the paths and the next command come after it.

The merge already happened, so this is a past-tense report. Fill `What was delivered` with the
feature that is now on the main branch, and `How it works` with what that feature does for the user,
for a reader who never opened `about.md`. `Files touched` names what the merge carried, and the
Deleted row is written even when it reads "none".

Then, after the seven blocks, state:

- The wiki result from STEP add-done.wiki — pages touched, an explicit no-op, or the "wiki not found" suggestion.
- The delivery index entry that `delivered.cjs` wrote, and the changelog path.
- **The docs index rebuild from STEP add-done.rebuild-docs-knowledge** — its node and edge counts, and the
  unresolved list when STEP add-done.rebuild-docs-knowledge found one. An unresolved relation points at a
  document that does not exist; it reaches the user here or nowhere.
- **Which evidence the merge gate accepted, and why.** On the PR route: the
  checks that concluded and the SHA they ran on, or that the repository had no
  required check configured. On the local route: that no PR existed, and which
  `PUBLISH_RECORD` value said so. A gate that quietly changes which evidence it
  accepts is worse than a slow one.
- **The deferred cleanup**, when `--cleanup` printed `WORKTREE_CLEANUP=DEFERRED`: the worktree and the local branch were kept, and the commands from its `HINT=` line are what is left to run.
- **Which route STEP add-done.pr-route and STEP add-done.local-route chose**, and on a Resume run, the STEPs it skipped
  and the refusal reason `gh pr view --json mergeStateStatus,mergeable` reports.
- The next activity, from the `add--ecosystem` Main Flows section, chosen for the current branch type
  and epic status.

### STEP add-done.handoff Offer the continuation

<!-- slot:agent-mode.offer fallback="fallbacks/agent-mode.add-done.offer.md" -->
<!-- feature:agent-mode:offer -->
<!-- /feature:agent-mode:offer -->
<!-- /slot:agent-mode.offer -->

**The documents the block points at**, each with the role it plays:

| Document | Role in the next activity |
|---|---|
| `.codeadd/docs/delivered.jsonl` | The delivery this run recorded, and what the index already holds |
| `.codeadd/docs/features/<id>-<slug>/about.md` | What the shipped feature is for, on the epic and hotfix routes |
| {{skill:add--ecosystem/SKILL.md}} | Main Flows, for the routing the branch type takes next |

---

## Rules

NEVER:
- Rename branches (git branch -m) to fix type errors — the prefix is intentional
- Use Glob before checking CHANGED_FILES paths

---

## Error Handling

| Error | Action |
|-------|--------|
| No `[NNNN][L]` ID in branch | Show error: branch must contain a valid feature/hotfix ID. NEVER suggest renaming |
| about.md not found | Degrade: changelog without scope context |
| iterations.jsonl not found | Degrade: use only about.md |
| Dir not in CHANGED_FILES | Fallback: Glob `.codeadd/docs/features/${FEATURE_NUMBER}-*/` |
| >50 files | Analyze top 20 HIGH + count rest |
| Merge conflict | Abort, suggest /add-hotfix |
