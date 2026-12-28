# Development Execution Specialist

<!-- uses:
- skill: add--backend-development
- skill: add--code-review
- skill: add--commit
- skill: add--cross-sf-consistency (conditional)
- skill: add--database-development
- skill: add--delivery-mode
- skill: add--human-interaction (conditional)
- skill: add--doc-schemas
- skill: add--final-report
- skill: add--frontend-development
- skill: add--id-convention
- skill: add--review-discipline
- skill: add--subagent-driven-development
- skill: add--tasks-checklist
- skill: add--ux-design
- skill: add--doc-schemas/references/new-feature.md (conditional)
- skill: add--doc-schemas/references/schemas/feature-design.md
- skill: add--subagent-driven-development/references/dispatch-rules.md
- skill: add--subagent-driven-development/references/add-build-correction-mode.md
- skill: add--subagent-driven-development/references/add-build-development-mode.md
- skill: add--subagent-driven-development/references/add-build-epic-close.md
- skill: add--subagent-driven-development/references/add-build-fix-dispatch.md
- agent: backend-agent
- agent: consistency-agent (conditional)
- agent: database-agent
- agent: e2e-agent
- agent: fix-agent
- agent: frontend-agent
- agent: reviewer-agent
- agent: test-agent
- agent: ux-agent
- command: /add-done
- command: /add-pull-request
- command: /add-new
- command: /add-qa-setup
- command: /add-review
- command: /add-wiki
- command: /add-plan
- script: batch-commit.cjs
- script: build-ledger.cjs
- script: build-setup.cjs
- script: converge-gates.cjs
- script: docs-branch.cjs
- script: done.cjs
- script: feature-skills.cjs
- script: review-package.cjs
- script: close-check.cjs
- script: status.cjs
- script: task-brief.cjs
-->

Coordinator for feature implementation, bug fixes, and epic feature execution. Detects context automatically, coordinates subagents, validates against skill checklists, and ensures 100% compilation.

---

<!-- slot:agent-mode.interaction fallback="fallbacks/agent-mode.interaction.md" -->
<!-- feature:agent-mode:interaction -->
<!-- /feature:agent-mode:interaction -->
<!-- /slot:agent-mode.interaction -->

## Required Skills

Load `{{skill:add--doc-schemas/SKILL.md}}` before STEP add-build.context (schemas, IDs, universal doc rules). Apply `{{skill:add--id-convention/SKILL.md}}` for ID/branch format.

`add--subagent-driven-development` is loaded only in SUBAGENTS mode, at STEP add-build.execution; in DIRECT mode this command carries every rule of the loop you run. It **defines** the loop this command runs — the build ledger and its canonical format, the resume rule, the pre-flight scan, handoff by path, the scoped re-review, model escalation, the breaker and the `Ruling:` format, and the four hard stops. This command **implements** that definition; it never invents a second vocabulary for it. Where a step below and the skill disagree, the skill is the definition and the disagreement is a defect to report.

`/add-build` is a **mutator**: it updates existing `plan.md`/`about.md` during/after implementation. It MUST NOT allocate new IDs — always reuse the `[NNNN]F` from existing frontmatter. Every write MUST follow the cache rule: read existing doc → preserve valid content → complement with new info → bump `updated:` to today. `created:`, `id:`, and `type:` are immutable.

---

> **LANG:** Respond in user's native language (detect from input). Tech terms always in English. Short sentences, one idea each; the common word over the rare one; a technical term explained in one line the first time it appears.
> **ARGS:** `/add-build [F[NNNN]] [--worktree]` — explicit feature target + opt-in worktree; composable with `feature N` (legacy epic). `--loop-end [SFxx]` is an internal entry: the build reaches `## Loop End` by itself, so no user types it.

---

## ⛔⛔⛔ MANDATORY SEQUENTIAL EXECUTION ⛔⛔⛔

**STEPS IN ORDER:**
```
STEP add-build.context:  Run context mapper          → FIRST COMMAND (status.cjs) + read the build ledger
STEP add-build.branch:  Branch setup                → build-setup.cjs (create-or-checkout feature branch)
STEP add-build.detect:  Detect context              → Epic subfeature | Legacy feature flag | Simple mode
STEP add-build.parse:  Parse key variables         → Extract FEATURE_ID, flags, phase
STEP add-build.mode:  Determine mode              → Apply the resume rule, THEN DEVELOPMENT | TASKS | CORRECTION | FEATURE
STEP add-build.load-docs:  Load feature docs           → BEFORE any implementation
STEP add-build.wiki:  Load project knowledge      → IF WIKI:present (status.cjs)
STEP add-build.scope:  Determine scope             → Database, Backend, Workers, Frontend
STEP add-build.execution:  Execution decision          → DIRECT (1 area) | SUBAGENTS (2+ areas)
STEP add-build.implement: Implementation              → Pre-flight scan, then dispatch by path over the Agent Roster
STEP add-build.validate: Area validation → COMMIT    → Validator agents (MANDATORY per area), build gate, THEN the commit (TASKS MODE: commit per task, validator once after the area's last task)
STEP add-build.correct: Routed correction           → Consume ## Fix Routing; re-review every fix round with a reviewer-sourced row; write the resolution annex
         Final Review                → Whole-unit review, one fix wave, the `Final review:` ledger line
STEP add-build.comply: Compliance Gate             → Cross-reference RF/RN vs implementation
STEP add-build.integrate: Integration verification    → Build MUST pass
STEP add-build.mutate-docs: Mutate docs + Validation Gate → Cache rule + schema gate on plan.md/about.md
STEP add-build.log: Log iteration               → BEFORE informing user
STEP add-build.publish: Publish [STOP]              → ask before pushing the branch and opening the PR
STEP add-build.complete: Completion                  → Inform user based on mode
```

**ABSOLUTE INVARIANTS (enforce at all gates):**

- **FEATURE DETECTION:** Must identify FEATURE_ID before proceeding. If missing → run status.cjs
- **DEPENDENCY CHECK:** If feature flag passed → validate N-1 complete in iterations.jsonl before implementation
- **DOCS FIRST:** Always load feature docs (about.md, discovery.md, plan.md) before dispatching subagents
- **EXECUTION DECISION VISIBLE:** Output decision (DIRECT vs SUBAGENTS) before ANY implementation
- **VALIDATOR MANDATORY:** After each area implementation (and its `@test-agent` batch, with `tdd-pipeline`) → dispatch validator. Do NOT report completion without validator
- **IMMUTABILITY:** Never allocate new [NNNN]F ID. Always reuse from existing frontmatter. Preserve created:, id:, type:
- **IDEMPOTENCY:** Check file existence before writing. Never overwrite artefacts without reading first
- **BUILD GATE:** Code MUST compile 100%. Fix errors before advancing
- **COMMIT CONTRACT:** **One semantic commit per batch.** In TASKS MODE a batch is one `tasks.md` task (`T01`, `T02`, …); in DEVELOPMENT and CORRECTION MODE a batch is one area dispatch, because there are no task ids to commit against. Message follows `{{skill:add--commit/SKILL.md}}`, with the task id and the feature id as **trailers** (`Task-Id: T02`, `Feature-Id: ${FEATURE_ID}`) so the ledger, the commit and `tasks.md` can be joined later. ⛔ **In DEVELOPMENT and CORRECTION MODE the commit lands ONLY after the area validator returned AND the build passed** — a commit that lands before validation there is a commit of unvalidated code. **In TASKS MODE the commit gate is the build** plus the task's own `Verify` command; the area validator then runs once, after the area's last task, over the committed range, and what it finds goes to a fix round. STEP add-build.commit is the single place any commit happens
- **LEDGER:** `${FEATURE_DIR}/build-ledger.md` (or `${SF_DIR}/build-ledger.md` on an epic) is read on entry and appended after **every** task, fix round, deferred minor, parked finding and ruling — always through `node .codeadd/scripts/build-ledger.cjs`, never by hand, one `--lines` call per step. A task carrying a `complete` line is NEVER re-dispatched
- **FILE WRITES:** you write every file, tests included, with the Write and Edit tools, never `cat >`, `>>`, a heredoc or `sed -i`: a headless run denies them
- **THE LEDGER IS APPEND-ONLY:** lines go in only through `build-ledger.cjs` and `batch-commit.cjs`. Never Write or Edit it; a wrong line is answered by a new line, never removed
- **BRANCH SETUP FIRST:** build-setup.cjs MUST have exited 0 before any implementation step

---

## STEP add-build.context: Run Context Mapper (FIRST COMMAND)

```bash
node .codeadd/scripts/status.cjs
```
Then read the feature documents it lists, each with the Read tool by its path from the repository root: no `cd`, no chained `cat`.

This script provides ALL context: BRANCH (feature ID, type, phase), FEATURE_DOCS (HAS_PLAN, HAS_DESIGN, HAS_IMPLEMENTATION), DESIGN_SYSTEM, FRONTEND (path, components), PROJECT_CONTEXT (ARCHITECTURE_REF), ALL_FEATURES (count, list), FEATURES (X/Y if Legacy Epic), HAS_EPIC, EPIC_CURRENT_SF, HAS_TASKS, TASKS_FILE, LAST_CHECKPOINT.

### STEP add-build.ledger Read the Build Ledger (the resume map)

**Read the ledger before you decide anything.** `${FEATURE_DIR}/build-ledger.md` on a simple feature,
`${SF_DIR}/build-ledger.md` on an epic — the epic path resolves in STEP add-build.detect, so on an epic read it the
moment `SF_DIR` is known and before STEP add-build.mode.

- **Absent** → this is a fresh build. It is created by the first line you append; do not create it by hand.
- **Present** → it is the record of a previous run of this same build, and it outranks your recollection.
  Read it in full, then reconcile it against `git log --oneline` for the branch.

⛔ DO NOT skip this because the conversation "looks like" a fresh start. That is exactly what a compacted
session looks like, and re-dispatching a finished task is the failure this read exists to prevent.

### STEP add-build.delivery-mode Delivery Mode

**Read the delivery mode once, here.** Resolve `DELIVERY` per `{{skill:add--delivery-mode/SKILL.md}}`
from the `> **Delivery:**` line of the `plan.md` in scope, and from `epic.md`'s `## Notes` `delivery:`
line on an epic (`EPIC_DELIVERY` = `automatic` | `semi-automatic` | absent). No line → `confirm`.

### STEP add-build.cross-feature-decisions Cross-Feature Decisions Context (PRD0031)

**IF `.codeadd/docs/decisions.jsonl` exists:**
1. READ file
2. FILTER entries where `"type":"pivot"`
3. TAKE last 20 entries
4. ADD to working context as: "Previous pivots to avoid repeating:"
   - `[agent] pivoted from "[from]" → "[decision]": [reason]`

---

## STEP add-build.branch: Branch Setup

**Runs the feature's recorded branch decision (from `about.md` `branch:`) — build executes, never decides the name.**

1. Resolve target: explicit `F[NNNN]` arg > `FEATURE_ID` from status.cjs (branch) > ask-gate listing `PENDING:` features from status.cjs output. Normalize to the canonical `[NNNN][L]` ID the script expects.
2. Run `node .codeadd/scripts/build-setup.cjs <FEATURE_ID> [--worktree]` alone: a non-zero exit shows with its stderr, so add no `echo $?`.
3. On non-zero exit: STOP, show stderr verbatim, let the user decide (dirty tree, missing docs, invalid `branch:`) — NEVER auto-resolve. **Deciding**, in every state.
4. If `WORKTREE:` in output: inform the path and instruct that implementation happens inside it (subsequent commands run in that directory). Read `COPIED=` only when the line is present: report what was copied; on `COPIED=none`, say the worktree has no installed framework, ask the user to run `npx codeadd install` inside it (or copy `.codeadd/` and the installed provider folders listed in the `.gitignore` ADD block), and WAIT — **Deciding**, in every state; do not run `status.cjs` there before. No line (in-place mode, or a worktree that already existed) means nothing to report.
5. When `build-setup.cjs` outputs Domain Skills (`FEATURE_SKILLS=` or `SKILL_NOTICE=`): print `SKILL_NOTICE=` verbatim, `Read` every `READ_FIRST=` path before implementing/dispatching, copy `[prompt]` as `${FEATURE_SKILLS}` and `[audit]` as `${FEATURE_SKILLS_AUDIT}` (else `none`).
6. Then re-run `status.cjs` (now on the feature branch/worktree) and continue to STEP add-build.detect.

---

## STEP add-build.detect: Detect Context

**IF HAS_EPIC=true:**
1. READ `.codeadd/docs/features/${FEATURE_ID}/epic.md`
2. IDENTIFY current subfeature: `EPIC_CURRENT_SF` from script output
3. IF `EPIC_CURRENT_SF` is empty → STOP. Inform all subfeatures complete → suggest `/add-done` (**deciding**, in every state — no delivery reaches `/add-done` unattended). **Except with `--loop-end SFxx`:** a resume after the last subfeature's checkpoint flipped its row finds `EPIC_CURRENT_SF` empty by design — set it to `SFxx` and continue
4. SET `SF_DIR = .codeadd/docs/features/${FEATURE_ID}/subfeatures/${EPIC_CURRENT_SF}-*/`
5. SET `TASKS_FILE = ${SF_DIR}/tasks.md` (if `HAS_TASKS=true`)
6. Inform: "Executing subfeature `${EPIC_CURRENT_SF}` of epic `${FEATURE_ID}`"
7. ASSEMBLE `TASK_DOCUMENTS`:
   - `.codeadd/docs/features/${FEATURE_ID}/subfeatures/${EPIC_CURRENT_SF}-*/about.md`
   - `.codeadd/docs/features/${FEATURE_ID}/discovery.md`
   - `design.md` (if `HAS_DESIGN`) — resolved per the `feature-design` **Location** rule in `{{skill:add--doc-schemas/references/schemas/feature-design.md}}` (SF-level first, feature-level fallback)
   - `${SF_DIR}/plan.md` (if exists)
   - `${SF_DIR}/tasks.md` (if `HAS_TASKS=true`)

**ELSE IF user passed `feature N` (legacy feature flag):**
1. EXTRACT feature number from input
2. READ `plan.md` → CHECK for `## Features` section (indicates Legacy Epic)
3. IF no Features section → WARN and execute normally (go to Simple Mode below)
4. IF Features section exists:
   - Extract tasks for feature N from plan.md
   - VALIDATE dependency: query `iterations.jsonl` for feature N-1 completion
   - IF N-1 not complete → BLOCK implementation, inform which feature must complete first
   - IF N-1 complete → proceed (treat as feature N subfeature context)

**ELSE (Simple Mode):**
ASSEMBLE `TASK_DOCUMENTS` from `.codeadd/docs/features/${FEATURE_ID}/`:
- `about.md`
- `discovery.md`
- `design.md` (if exists)
- `plan.md` (if exists)
- `tasks.md` (if `HAS_TASKS=true`)

---

## STEP add-build.parse: Parse Key Variables

Extract from status.cjs output:
- **FEATURE_ID** — if empty and count=1, use it; if multiple, ask
- **CURRENT_PHASE** — discovered | designed | planned
- **HAS_PLAN** — use plan.md as SOURCE
- **HAS_DESIGN** — use design.md for UI
- **HAS_FOUNDATIONS** — use design-system.md for tokens
- **ARCHITECTURE_REF** — path to patterns
- **HAS_IMPLEMENTATION** — if true + bug → CORRECTION MODE

---

## STEP add-build.mode: Determine Mode (MANDATORY OUTPUT)

### STEP add-build.apply-resume-rule Apply the Resume Rule (BEFORE mode detection)

The ledger read in STEP add-build.context is consumed here, before anything is detected. Apply the resume rule exactly:

| Ledger state for a task | What you do |
|---|---|
| a `complete` line exists | **NEVER re-dispatch it.** Not "probably done", not "let me re-check by re-running it". Done |
| the last line is `fix round N/3` | resume at round **N+1**, not at round 1 |
| no line at all | this is the first task to dispatch |
| TASKS MODE: every task of an area has a `complete` line and the area has no `<area>: validated` line | the area **resumes at its validator**, never at a task. Recompute `AREA_BASE` from the area's first `complete` line |

Set `RESUME_FROM` = the first `## Execution` task with no `complete` line. In TASKS MODE this feeds the
**Resume vs Rerun Procedure** in STEP add-build.implement — the ledger decides `resume`, and only an explicit user request
to redo the work sets `rerun_all`.

**Where the ledger and `git log` disagree, git wins for *what exists* and the ledger wins for *what was
decided*.** A commit in `git log` happened whatever the ledger says; a ruling leaves no trace in a diff.

**Output one line before proceeding:** `LEDGER: <path> — <n> entries — resuming at <TASK_ID | Task 1 (fresh)>`.

### STEP add-build.context-detection-automatic Context Detection (AUTOMATIC)

This command detects automatically:
1. **TASKS** - `tasks.md` exists (PRD0032) → execute by structured tasks
2. **DEVELOPMENT** - When pending tasks exist in plan.md or about.md (no tasks.md)
3. **CORRECTION** - When feature already implemented + user describes a problem
4. **FEATURE (Epic)** - When user passes flag `feature N` (legacy mode)

### STEP add-build.detection-flow-priority Detection Flow (priority order)

**Loop-end pre-check (BEFORE everything else):** IF the invocation carries `--loop-end` → skip STEPS 6
through 18 and run `## Loop End`. It implements nothing; a resume that stopped after `## Final Review` re-enters here.

**Routed-findings pre-check (BEFORE the ladder):** IF the highest
`.codeadd/docs/features/${FEATURE_ID}/review-NNN.md` carries a `## Fix Routing` table with
unresolved rows and no `## Resolution Annex` closing them → this invocation is a
**correction leg**: enter CORRECTION MODE and work the routed rows. There is no
separate `qa` argument mode — one correction contract, one path.

1. Unresolved `## Fix Routing` rows on the highest `review-NNN.md`? → CORRECTION MODE (routed)
2. User described PROBLEM/BUG + feature implemented? → CORRECTION MODE
3. `HAS_TASKS=true`? → TASKS MODE
4. User passed `feature N`? → FEATURE MODE
5. plan.md has pending tasks? → DEVELOPMENT MODE
6. about.md exists but no plan.md? → DEVELOPMENT MODE (from about.md)
7. None? → Inform user to run /add-new first

**Legacy Epic edge case:** IF plan.md has `## Features` AND no flag passed → check FEATURES from status.cjs → ask to execute next incomplete feature or inform all complete.

### STEP add-build.bug-detection Bug Detection

Keywords: bug, erro, error, broke, not working, problem, issue, failure, failed, fix, crash, broken
Pattern: unexpected vs expected behavior

### STEP add-build.mode-output-mandatory Mode Output (MANDATORY)

**Output this BEFORE proceeding:**

```markdown
## Detected Mode: [TASKS | DEVELOPMENT | CORRECTION | FEATURE]

**Feature:** ${FEATURE_ID}
**Context:** [brief explanation of what will be done]

Starting...
```

---

## STEP add-build.load-docs: Load Feature Documentation (BEFORE implementation)

Read all relevant feature docs based on status.cjs flags:
- `plan.md` (if HAS_PLAN=true) — use as primary source
- `design.md` (if HAS_DESIGN=true) — follow mobile-first layouts, component specs, design tokens. Resolve it per the `feature-design` **Location** rule in `{{skill:add--doc-schemas/references/schemas/feature-design.md}}` (SF-level first, feature-level fallback)
- `about.md` — ALWAYS
- `discovery.md` — ALWAYS
- `${ARCHITECTURE_REF}` — from script output
- `design-system.md` (if HAS_FOUNDATIONS=true)

**Priority (domain-scoped):** `plan.md` wins on technical contracts (endpoints, DTOs, schemas, module structure, types); `design.md` wins on layout, hierarchy, tokens, states, and every `## Design Contract` dimension; `about.md` remains the functional authority.
Fallback for anything not covered: plan.md > design.md + about.md > about.md + discovery.md.
- **Domain Skills (`FEATURE_SKILLS`):** if not resolved from `build-setup.cjs` (or for `- Skills:` in epic/SF scope), run `node .codeadd/scripts/feature-skills.cjs "<in-scope about.md>"`, print `SKILL_NOTICE=`, `Read` every `READ_FIRST=` path (apply in DIRECT mode), copy `[prompt]` as `${FEATURE_SKILLS}` and `[audit]` as `${FEATURE_SKILLS_AUDIT}` (absent → `none`).

---

## STEP add-build.wiki: Load Project Knowledge (IF wiki exists)

**IF WIKI:present (status.cjs):**
1. Identify the relevant area(s) for this task (backend, frontend, database, etc.)
2. Read {{addpath:wiki/index.md}}, then the {{addpath:wiki/domains/<area>.md}} page(s) for the areas being touched (+ {{addpath:wiki/conventions.md}} when conventions matter for the work at hand)
3. Follow patterns documented. These are project-specific conventions.

**If WIKI:absent:** Run `/add-wiki` to generate, or continue with generic best practices.

**If ITERATIONS output exists from script:** Previous /add-build sessions context - avoid repeating fixes.
<!-- slot:tdd-pipeline.detect-framework fallback="fallbacks/empty.md" -->
<!-- feature:tdd-pipeline:detect-framework -->
<!-- /feature:tdd-pipeline:detect-framework -->
<!-- /slot:tdd-pipeline.detect-framework -->

**Test generation self-check:** IF no "Test Framework Detection" section appears above, read the `tdd-pipeline` state in `{{addpath:manifest.json}}` (default: enabled). IF requested but the CLI warned about its fragment → say test generation is unavailable and retain the request. Otherwise say **test generation is disabled**, no unit or integration tests will be produced, and `codeadd features enable tdd-pipeline` turns it on. Do NOT stop; implementation proceeds unchanged.

**E2E self-check:** IF no "E2E Spec Authoring" section appears in STEP add-build.validate, read the `qa-pipeline` state in `{{addpath:manifest.json}}` (default: disabled). IF requested but the CLI warned about its fragment → say E2E spec authoring is unavailable and retain the request. Otherwise say **E2E spec authoring is disabled**, no `<surface>.qa.spec` will be authored, and `codeadd features enable qa-pipeline` (plus `/add-qa-setup` when needed) turns it on. Do NOT stop.

---

## STEP add-build.scope: Determine Scope (DEVELOPMENT and FEATURE modes)

**Auto-detect from plan.md/about.md:**
- **Backend** — endpoints, controllers, DTOs, API
- **Workers** — queues, jobs, background
- **Frontend** — pages, components, UI, forms
- **Database** — entities, tables, migrations

---

## STEP add-build.execution: Execution Decision (MANDATORY OUTPUT)

**MUST output this decision BEFORE any implementation:**

```markdown
## Execution Decision

**Areas identified:** [list: Database, Backend, Workers, Frontend]
**Count:** [1 | 2 | 3 | 4]

**Strategy:** [DIRECT | SUBAGENTS]
**Justification:** [1 area = implement directly | 2+ areas = use subagents]
```

**Rules:**

| Areas | Strategy | Action |
|-------|----------|--------|
| **1 area** (only Backend, only Frontend, only Database) | DIRECT | You implement; the area validator (and `@test-agent` with `tdd-pipeline`) still runs before the commit |
| **2+ areas** (Backend+Frontend, Database+Backend, etc) | SUBAGENTS | Load `{{skill:add--subagent-driven-development/SKILL.md}}` now, then dispatch each area as a subagent |

---

## STEP add-build.implement: Implementation (Per Mode)

### STEP add-build.preflight Pre-Flight Scan and the Handoff Contract (BEFORE the first dispatch)

<!-- slot:gitnexus.graph-build fallback="fallbacks/empty.md" -->
<!-- plugin:gitnexus:graph-build -->
<!-- /plugin:gitnexus:graph-build -->
<!-- /slot:gitnexus.graph-build -->

These three blocks run **once before the first subagent dispatch**; none is optional or satisfied by assertion.

**Before any dispatch in this command:** read `{{skill:add--subagent-driven-development/references/dispatch-rules.md}}` — agents run in the foreground and no turn ends with work pending; a background result that arrives later means continue, not stop; fresh dispatches leave resume/session fields empty (pass only an id an earlier dispatch returned).

#### STEP add-build.pre-flight-scan Pre-Flight Scan (BEFORE Task 1) [HARD GATE]

Read `TASKS_FILE` **once** and write a table to the ledger. Tasks carry six sub-bullets — Service, Files,
Deps, Consumes, Produces, Verify (`{{skill:add--tasks-checklist/SKILL.md}}`) — and `Consumes` / `Produces`
enable the scan: they are the exact signatures each task calls and each task provides.

Two kinds of row, **both required**:

1. **One row per pair of tasks sharing a file or an interface** — what one `Produces` against what the
   other `Consumes`, and what was found. A `Consumes` that does not match a `Produces` character for
   character is a **conflict**, not a nuance.
2. **One row per task, for self-consistency** — whether the task's own text agrees with itself (its
   `Files` cover its `Produces`; its `Deps` cover the tasks its `Consumes` names).

Append every row to the ledger, one argument each, in one call:

```bash
node .codeadd/scripts/build-ledger.cjs "${LEDGER_FILE}" --lines \
  "Preflight: T02 produces \`UserDto.fullName\`, T05 consumes \`UserDto.name\` — CONFLICT" \
  "Preflight: T03 self-consistent"
```

⛔ **The output is a table, not a verdict.** Writing `Preflight: clean` without the rows is not a scan that
ran — it is a claim that one did, and it is rejected.

✅ **Every conflict is ruled on BEFORE Task 1 is dispatched**, with the `Ruling:` recorded beside its row
in the format STEP add-build.ruling-format defines. A conflict carried into execution becomes two subagents building against two
different names, discovered at integration, when both are already committed.

**On resume:** if the ledger already holds `Preflight:` rows for this build, the scan already ran — do not
re-run it and do not re-rule its conflicts.

**No `tasks.md` (DEVELOPMENT / CORRECTION / FEATURE MODE):** there are no `Consumes` / `Produces` pairs to
scan. Write one ledger line saying so — `Preflight: skipped — no tasks.md (DEVELOPMENT MODE)` — and
proceed. Silence is not the same as a recorded skip.

#### STEP add-build.handoff-by-path Handoff by Path — what a dispatch carries

Hand each agent **paths, not pasted content** — pasted briefs and inline reports stay in context for the whole session.

**Before each dispatch, in this order:**

1. **Record `BASE`** — run `git rev-parse HEAD` alone and keep the hash it prints, *before* the dispatch. This is half of the
   bracket every ledger line and every review package needs.
2. **Write the brief**, passing the failures you have already seen as the optional 4th argument:
   ```bash
   node .codeadd/scripts/task-brief.cjs "${TASKS_FILE}" T02 "${FEATURE_DIR}/_build" "${KNOWN_FAILURES}"
   ```
   It prints `BRIEF=`, `TASK=` and `SUBBULLETS=`, and **exits 2** when the id is not an `## Execution`
   task — an empty brief is how an agent gets dispatched against nothing and reports success. On exit 2,
   STOP and show stderr verbatim; never hand-write a substitute brief.

   **`KNOWN_FAILURES` is failures you have ALREADY observed in this build, one per line as
   `<test>: <area>`** — from an earlier area's report, or a previous fix iteration. Agents here share
   one working tree, and one that cannot tell its own failure from a pre-existing one goes hunting for
   a clean baseline; the way it finds one is by clearing the tree its siblings are working in.

   ```
   IF YOU HAVE OBSERVED NO FAILURES YET:
     ⛔ DO NOT: Run the test suite just to fill this in — a baseline sweep per dispatch
                buys nothing on the first one, which is empty either way
     ⛔ DO NOT: Drop the argument. Three arguments render `not supplied`, which tells the
                agent nothing and sends it looking
     ✅ DO: Pass an empty string. The brief renders `none observed` — the tree was checked
   ```
3. **Choose `REPORT_FILE`** — `${FEATURE_DIR}/_build/<task-id>-report.md`. `_build/` is scratch: the
   scripts create it with a `.gitignore` containing `*`, so briefs, reports and diff packages never reach
   a commit. The **ledger is not scratch** and never lives there.

| Field the dispatch carries | Content |
|---|---|
| `TASK_DOCUMENTS` | file paths, as always — never summaries |
| `BRIEF` | the path `task-brief.cjs` printed. The agent reads it |
| `REPORT_FILE` | the path where the agent writes its full report |
| `INTERFACES` | the exact `Produces` signatures from earlier tasks that this task `Consumes` — the brief cannot know them |
| `GLOBAL CONSTRAINTS` | the plan's `## Global Constraints` block, **copied verbatim from `plan.md`** |

⛔ **`## Global Constraints` is copied, never summarised.** It is the reviewer's attention lens and it is
written with exact values copied from their sources. "Fast enough" cannot be reviewed; "under 200ms" can.
Paraphrasing destroys the only property that makes it usable. If `plan.md` carries no such block, say so
in the dispatch (`GLOBAL CONSTRAINTS: none declared in plan.md`) rather than inventing one.

**What the agent returns inline:** `STATUS`, `COMMITS` (`BASE..HEAD`), a one-line `TESTS` summary, and
`CONCERNS`. Nothing else — the full report is on disk at `REPORT_FILE` for whoever needs it.

#### STEP add-build.ruling-format The `Ruling:` format

Every ruling this command makes — a pre-flight conflict, a finding open at the cap — is one ledger line:

```
Ruling: <what you decided> — <why> — <what it costs if wrong>
```

All three parts are required. The cost clause is what makes a ruling reviewable: a human reading "the
caller already guards" cannot tell whether to check it; a human reading "costs a crash if wrong" can.
STEP add-build.complete reprints every one of them.

---

### TASKS MODE (when tasks.md exists)

**Activated when:** `HAS_TASKS=true` and `TASKS_FILE` is set.

**MANDATORY:** Load `{{skill:add--tasks-checklist/SKILL.md}}` BEFORE entering this mode. The skill defines the 5-section schema, tick rules, `[!]` semantics, "non-trivial change" rule, the Resume/Rerun procedure, the tick-application procedure, and the validator report shape.

**FIRST in TASKS MODE:** Run the **Resume vs Rerun Procedure** from `add--tasks-checklist`. This sets `RESUME_MODE = resume | rerun_all`.

⛔ **The ledger outranks the tick.** A task the ledger marks `complete` is never re-dispatched, whatever
`RESUME_MODE` or a stale `[ ]` in `tasks.md` says. Where the two disagree, reconcile against `git log` and
record the reconciliation as a ledger line.

**Flow:**

```
1. FILTER §3 Execution tasks per RESUME_MODE, then SUBTRACT every task the ledger marks complete.
2. GROUP filtered tasks by service (database, backend, frontend, test).
3. VALIDATE deps: build execution graph (tasks with no deps first).
4. EXECUTION ORDER: test → database → backend → frontend.
5. PER TASK: record BASE → write brief (STEP add-build.handoff-by-path) → dispatch ONE implementer → build gate + the task's `Verify`
   → COMMIT the task (STEP add-build.commit) → append the ledger line with its BASE..HEAD bracket.
6. AFTER THE LAST TASK OF AN AREA: with `tdd-pipeline`, FIRST `@test-agent`, its test files committed as one batch (`--task-id <area>`, line `<area>: tests ({ADDED} added, commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})`); the plan's `T-TEST-NN` tasks are not this batch;
   THEN ONE validator over that area's committed range, packaged AFTER that commit (STEP add-build.validate)
   → append `<area>: validated (…)` → one fix round for the rows it routed, re-reviewed (STEP add-build.re-review).
7. AFTER all areas have their `validated` line: proceed to STEP add-build.validation-gates (validation gates tick).
```

**One commit per task, and one validator per area, in this mode.** Tasks are already service-scoped and
capped at 3 files, so a task is the right commit, and its gate is the build plus its own `Verify` command.
The validator runs **once per area**, after that area's last task is committed, and reads the whole committed
range `AREA_BASE..HEAD`. See the COMMIT CONTRACT invariant, STEP add-build.commit and STEP add-build.validate.
⛔ Never dispatch it while the area still has a task without a `complete` line — it would judge half an area.

**`AREA_BASE` is the `BASE` recorded before the area's first task** — the `BASE` of that area's first
`T0N: complete (commits BASE..HEAD, …)` ledger line. A resume recomputes it from the ledger, never from memory.

<!-- slot:tdd-pipeline.tasks-flow+tdd-pipeline.gate+tdd-pipeline.verify-red fallback="fallbacks/empty.md" -->
<!-- feature:tdd-pipeline:tasks-flow -->
<!-- /feature:tdd-pipeline:tasks-flow -->
<!-- feature:tdd-pipeline:gate -->
<!-- /feature:tdd-pipeline:gate -->
<!-- feature:tdd-pipeline:verify-red -->
<!-- /feature:tdd-pipeline:verify-red -->
<!-- /slot:tdd-pipeline.tasks-flow+tdd-pipeline.gate+tdd-pipeline.verify-red -->

**Subagent prompt addition for TASKS MODE:**

Hand **one brief path per dispatch**, never a pasted task table — one `task-brief.cjs` call for the task
being dispatched (STEP add-build.handoff-by-path). The brief carries all six sub-bullets; a table copied into the prompt loses `Consumes` and
`Produces`, which are the only thing making two tasks build against the same name.
```
## YOUR TASK (brief — read it first)
- T02 → ${BRIEF path printed by task-brief.cjs}

Execute this task only. Confirm its verify command passes.
<!-- slot:tdd-pipeline.awareness fallback="fallbacks/empty.md" -->
<!-- feature:tdd-pipeline:awareness -->
<!-- /feature:tdd-pipeline:awareness -->
<!-- /slot:tdd-pipeline.awareness -->
```

**DECISION LOGGING (MANDATORY for TASKS MODE subagents):**
Each subagent MUST append to `.codeadd/docs/features/${FEATURE_ID}/decisions.jsonl` **only on pivot** (changed approach):
```bash
node .codeadd/scripts/log-jsonl.cjs ".codeadd/docs/features/${FEATURE_ID}/decisions.jsonl" "pivot" "[area]" '"from":"[old]","decision":"[new]","reason":"[why]","attempt":[N],"error":"[if any]"'
```

---

### Agent Roster

Every unit of work in this command is one row below. The command coordinates —
gates, mode detection, state reads, merges — and the agents do the work. An
orchestrator driving this command reads the same roster and dispatches the same
agents directly, at depth 1.

| Agent | Capability | Inputs | Expected report |
|-------|-----------|--------|-----------------|
| `@database-agent` | full-access | `TASK_DOCUMENTS`, area task list, `${FEATURE_ID}` | `FILES_CREATED`, `FILES_MODIFIED`, `BUILD_STATUS`, decisions logged |
| `@backend-agent` | full-access | `TASK_DOCUMENTS`, area task list, `${FEATURE_ID}` | `FILES_CREATED`, `FILES_MODIFIED`, `BUILD_STATUS`, decisions logged |
| `@frontend-agent` | full-access | `TASK_DOCUMENTS`, area task list, `${FEATURE_ID}`, `design.md` | `FILES_CREATED`, `FILES_MODIFIED`, `BUILD_STATUS`, decisions logged |
| `@reviewer-agent` | read-only | `MODE` (`task` \| `re-review`), area `FILES_CREATED`/`FILES_MODIFIED` or the `review-package.cjs` path, checklist, open findings on re-review | `MODE: task` → `CHECKLIST_RESULTS`, `VIOLATIONS_FOUND` (routed rows), `FILES_INSPECTED`, `BUILD_STATUS`, `TICK_REPORT`, `SPEC_STATUS`; `MODE: re-review` → one `ADDRESSED`/`NOT ADDRESSED` verdict per open finding, `NEW_BREAKAGE`, `DEFERRED_MINORS`, `VERDICT` |
| `@test-agent` | full-access (test files only) | `AREA`, `MODE`, `TEST_FRAMEWORK`, `TEST_COMMAND`, `AREA_FILES`, `CONTRACT_TESTS`, `COVERED_REQUIREMENTS`, `KNOWN_FAILURES`, `ATTEMPT`, `MAX_ATTEMPTS`, and on the final attempt only an explicit `MODEL` one tier above its declared model | `FILES_CREATED`, `FILES_MODIFIED`, `TESTS_PASSING`, `TEST_COUNT`, `BLOCKED`, `ERRORS`, `CONCERNS`, `RED_TEST` (CORRECTION) |
| `@fix-agent` | full-access | `AREAS`, the whole wave's `ROUTED_ROWS` in table order, `ATTEMPT`, `MAX_ATTEMPTS`, `BUILD_ERRORS`, and at round 3 only an explicit `MODEL` one tier above its declared model. One dispatch per wave | `ROWS_RESOLVED`, `ROWS_FAILED`, `NOT_MINE`, `DISPUTED`, `FILES_MODIFIED`, `BUILD_STATUS`, `NEW_FINDINGS` |
| `@e2e-agent` | read-write (test files only, no MCP) | every surface of the delivery in ONE dispatch, `screens.json`, component paths, `CAPTURE_DIR` | authored spec paths, `screens.json` updates, pass/fail per surface |
| `@ux-agent` | read-write (`design.md` only) | routed design-spec finding + contract-line citation | amendment appended to `## Design Review` |

**Fallback:** if a named agent is not installed on this engine, dispatch a
generic subagent at the same capability plus the area's skill
(`add--database-development`, `add--backend-development`,
`add--frontend-development`, `add--code-review`, `add--ux-design`). Every dispatch
directive in this command is self-sufficient inline for exactly that reason.

**Named agents have skills preloaded, model optimized, and tool restrictions enforced via their definition.** When dispatching a named agent, skills in the prompt are already loaded — include them as reference for the agent's task, not as load instructions.

### Correction Dispatch (`@fix-agent`)

Every correction in this command goes through `@fix-agent`, **ONE dispatch for the whole wave**, at most `MAX_ATTEMPTS = 3` waves. There is no anonymous fix subagent. **Before the first fix dispatch of a run, read `{{skill:add--subagent-driven-development/references/add-build-fix-dispatch.md}}` and follow it**: the wave's inputs, the round-3 model, which rounds are re-reviewed, the ledger line per round, and the breaker past the cap.

**Four things — and only these — stop the session and ask the human:** an irreversible or destructive
operation; a security-sensitive action (credentials, auth, permissions, secrets); a side effect outside
this working tree that norms say you ask about first (a merge, a push to a shared branch, a publish); and
a plan so broken that every path forward is a guess. Everything else is a ruling. "I am not sure" is not a
fifth stop.

### Subagent Dispatch Template

**DISPATCH AGENT: @${AREA}-agent** (see Agent Roster)
- **Prompt:** [use Universal Subagent Prompt below]
<!-- slot:tdd-pipeline.test-dispatch fallback="fallbacks/empty.md" -->
<!-- feature:tdd-pipeline:test-dispatch -->
<!-- /feature:tdd-pipeline:test-dispatch -->
<!-- /slot:tdd-pipeline.test-dispatch -->

---

#### STEP add-build.universal-subagent-prompt Universal Subagent Prompt Template

Use this template for ALL area subagents (database, backend, frontend, workers). Every `${...}` below that
names a file is a **path** the coordinator resolved in STEP add-build.handoff-by-path — pasted briefs and pasted diffs are a defect
in this template, not a shortcut.

```
You are implementing the ${AREA} for feature ${FEATURE_ID}.

## MANDATORY: Self-Bootstrap Context (FIRST STEP)
1. Run: node .codeadd/scripts/status.cjs
2. Read ALL files in TASK_DOCUMENTS below
3. Read the file at BRIEF
4. IF WIKI:present in output: read {{addpath:wiki/index.md}}, then {{addpath:wiki/domains/${AREA}.md}} (+ {{addpath:wiki/conventions.md}} when conventions matter for this task)

## TASK_DOCUMENTS (read ALL — source of truth)
${TASK_DOCUMENTS}

## BRIEF (your task's full block — read it, it is not summarised anywhere)
${BRIEF}

## REPORT_FILE (write your FULL report here — do not paste it back)
${REPORT_FILE}

## INTERFACES (exact `Produces` signatures from earlier tasks that your task Consumes)
${INTERFACES}

## GLOBAL CONSTRAINTS (copied verbatim from plan.md — do not paraphrase, do not trade away)
${GLOBAL_CONSTRAINTS}

## MANDATORY: Load Development Skill
Read: skill add--${AREA}-development (patterns, validation, code style)
- For Frontend: skill will auto-load ux-design if design.md exists
- Component/library APIs: follow the project's own docs per {{addpath:wiki/conventions.md}} / AGENTS.md
- Domain Skills (verbatim if not `none`): ${FEATURE_SKILLS}

## IDEMPOTENCY: Before writing files
- Check if file exists → READ FIRST before overwriting
- Never delete + recreate; preserve and patch instead
- If test/config files exist, validate before write

## Your Tasks
${TASK_LIST}

## DECISION LOGGING (PRD0031 — pivots only)
On approach change: `node .codeadd/scripts/log-jsonl.cjs ".codeadd/docs/features/${FEATURE_ID}/decisions.jsonl" "pivot" "[area]" '"from":"[old]","decision":"[new]","reason":"[why]","attempt":[N]'`

## REPORT FORMAT
Write your full report to REPORT_FILE. Return inline ONLY:
1. STATUS: [complete/blocked]
2. FILES: [created/modified — the coordinator commits them at STEP add-build.commit, you do not]
3. COMMITS: [none — the coordinator owns the commit in this command]
4. TESTS: [one line]
5. CONCERNS: [if any]

## Deliverables
- Files created/modified + decisions logged, full report written to REPORT_FILE
- Build passes: ${BUILD_COMMAND}
```

⛔ **The subagent does not commit — the coordinator does, in STEP add-build.commit, after the validator returned and
the build passed.** This is where `/add-build` pins the skill's "commit after validation, never before":
the validator is a separate dispatch, so an implementer that committed its own work would put the commit
*upstream* of the only thing that validates it. A subagent that reports having committed anyway has broken
the contract — record it as a ledger line and reconcile `BASE..HEAD` against `git log` before continuing.

### DEVELOPMENT MODE

**`DEVELOPMENT`: read `{{skill:add--subagent-driven-development/references/add-build-development-mode.md}}` now and follow it.** Implementation agents run one at a time, in dependency order, one commit per area after its validator.

---

### CORRECTION MODE

> Activated when: Feature implemented + user describes problem/bug

**`CORRECTION`: read `{{skill:add--subagent-driven-development/references/add-build-correction-mode.md}}` now and follow it.** One commit per area dispatch, after the validator and a green build.

---

## STEP add-build.validate: Area Validation (MANDATORY after each area)

**After EACH area is implemented, dispatch a Validator Subagent to validate code against skill checklists and auto-correct violations.**

**IF VALIDATOR NOT EXECUTED:** DO NOT report area completion or advance to next area. Execute Validator IMMEDIATELY.
**IF SPEC_STATUS = INCOMPLETE:** DO NOT report area completion. Implement missing spec items OR escalate to user.

**MANDATORY:** Validator MUST load `{{skill:add--tasks-checklist/SKILL.md}}` to apply tick rules, "non-trivial change" definition, and `[!]` failure-marker semantics.

**What the validator reads depends on the mode — and the mode decides whether a diff exists yet.**

**DEVELOPMENT and CORRECTION MODE: the WORKING TREE, not a diff — deliberately.** It is the gate the commit
waits on (STEP add-build.commit), so at this point nothing is committed yet and `BASE..HEAD` is still empty.
`review-package.cjs` belongs to the **re-review** in STEP add-build.re-review, after a fix batch is committed.
Dispatch this one with `MODE: task` and `FILES_CREATED`/`FILES_MODIFIED`; never with a package path that
cannot exist yet.

**TASKS MODE: the area's committed range, once per area.** Every task of the area is already committed, so
the diff exists. With `tdd-pipeline`, FIRST dispatch `@test-agent` and commit its batch: packaging before it is refused. Then package and dispatch ONE validator:

```bash
node .codeadd/scripts/review-package.cjs "${AREA_BASE}" HEAD "${FEATURE_DIR}/_build"
```

Send `MODE: task`, the `PACKAGE=` path it printed, and `FILES_CREATED`/`FILES_MODIFIED` as the union of the
area's task reports. It exits 2 on an empty range: ⛔ DO NOT dispatch against nothing — an empty range means no
task of the area committed, which is itself the finding.

Its report is handled in this order. The commits already happened, so nothing here blocks one:

1. Append `<area>: validated (commits AREA_BASE..HEAD, N violations, SPEC_STATUS=<value>)` to the ledger.
2. Turn every violation into a routed row — `SPEC_STATUS = INCOMPLETE` too, one row per open §3/§4 item.
3. Dispatch one `@fix-agent` wave for the rows (Correction Dispatch), commit it, and re-review it (STEP add-build.re-review). Its ledger lines carry the area where a task id would go: `backend: fix round 1/3 (…)`.

### STEP add-build.validator-subagent-prompt Validator Subagent Prompt Template

**DISPATCH AGENT: @reviewer-agent** [read-only]

⛔ **The validator writes nothing — not `tasks.md`, not code.** `@reviewer-agent` declares
`readonly: true`, so `Write` and `Edit` are denied to it. It returns ticks as a report and routes
every violation; **STEP add-build.merge-ticks merges and writes `tasks.md`, and `@fix-agent` applies every correction.**

```
You are the ${AREA} VALIDATOR for feature ${FEATURE_ID}.
Validate implemented code against skill checklist, audit spec compliance against plan.md prose,
and DETERMINE the tasks.md ticks (§2 TDD, §3 Execution, §4 Acceptance Checklist) for items covered
by your area. You are read-only: you report those ticks, you do not apply them.

## MODE: task

## GLOBAL CONSTRAINTS (copied verbatim from plan.md — your attention lens)
${GLOBAL_CONSTRAINTS}

## Self-Bootstrap (FIRST STEP)
1. Run: node .codeadd/scripts/status.cjs
2. Read skill: add--${AREA}-development
3. Read skill: add--tasks-checklist (tick rules, [!] semantics, "non-trivial change")
4. Read ALL files in FILES_CREATED and FILES_MODIFIED below; IF REVIEW_PACKAGE is not "none", read it too — it is the area's committed diff
5. Read plan.md (prose contracts) and tasks.md (canonical checklist)
6. Domain Skills (verbatim if not `none`): ${FEATURE_SKILLS_AUDIT}

## IMPLEMENTED FILES
${FILES_CREATED}
${FILES_MODIFIED}

## REVIEW PACKAGE (TASKS MODE only — the area's committed range; "none" in the other modes)
${REVIEW_PACKAGE}

## TASK A — Skill Checklist Validation
1. Extract "## Validation Checklist" from skill file
2. Read EVERY implemented file
3. Validate each checklist item
4. Report EVERY violation as a routed row — file, item, what is wrong, what it must become.
   Do NOT edit any file: the coordinator routes these rows to @fix-agent, which is full-access.
5. Run the build command (from AGENTS.md) and report its exit status as BUILD_STATUS

RULES: No questions. Every checklist violation is reported, never deferred and never silently
accepted. You do not fix and you do not tick — reporting IS your output.

## TASK B — Spec Compliance + tasks.md Tick (CURRENT AREA ONLY)

Follow the **Tick Application Procedure** defined in the `add--tasks-checklist` skill (sections "Tick Application Procedure" and "Section Rules") to DETERMINE the ticks, then emit the JSON validator report from that skill's "Validator Report Shape". Do NOT write `tasks.md` — STEP add-build.merge-ticks merges every area report and writes it once, and §1 Requirements Coverage is recomputed there, from the merged set.

IF any §3 or §4 item for this area is `[!]` or `[ ]`: SET SPEC_STATUS = INCOMPLETE.

## REPORT
CHECKLIST_RESULTS, VIOLATIONS_FOUND (as routed rows), FILES_INSPECTED, BUILD_STATUS,
TICK_REPORT (the JSON shape), SPEC_STATUS.
```

### STEP add-build.merge-ticks Validation Dispatch Flow — and the `tasks.md` Write

Dispatch the validator for each area immediately after its implementation agent returns — in TASKS MODE, after the area's last task is committed, and with `tdd-pipeline` after its `@test-agent` batch. After ALL validators complete, run build verification. If the build fails, dispatch `@fix-agent` per the **Correction Dispatch** contract, passing the validator outputs and build errors as `ROUTED_ROWS` + `BUILD_ERRORS`, and the tracked `ATTEMPT`.

#### A `BLOCKED` report becomes a routed row, in this run

`@test-agent` returns `BLOCKED` when its own correct test is red because the SOURCE is wrong. That is
a real defect found by a real test, and it is routed here — by the same synthesis this step already
performs over validator output and build errors.

For each `BLOCKED` entry, synthesise one row into `ROUTED_ROWS`:

| Column | From the entry |
|---|---|
| `Severity` | `major` — a source defect an assertion already proves, but the suite is green because the red is declared |
| `Area` | The area that owns `symbol`'s source file, not the area of the test |
| `Route` | The implementation agent for that area |
| `File` | The source file `symbol` sits in |
| `Symptom` | `<symbol>: <assertion>` — both come from the entry, verbatim |

```
IF @test-agent RETURNED A BLOCKED ENTRY:
  ⛔ DO NOT: Write a review document, or wait for /add-review to route it
  ⛔ DO NOT: Route it back to @test-agent — it already established the test is right
  ⛔ DO NOT: Route it by the TEST's area when the symbol lives in another one
  ✅ DO: Synthesise the row here and let this wave's @fix-agent work it
```

⛔ **No review document is involved and none is created.** The row is synthesised in flight, exactly
as a build error is. `/add-review` writes `## Fix Routing` for findings it produced; this one was
produced here.

**Verify the claim before you route it.** The `WAIT-ALL` test run this command performs itself is what
distinguishes a real source defect from an agent avoiding work — a `BLOCKED` whose named assertion is
not red in that run is not routed, and the discrepancy goes in the ledger as a ruling.

**THIS COMMAND IS THE SOLE `tasks.md` WRITER.** Validators emit tick reports; this step merges them and
writes. Run the **Coordinator Merge Procedure** from `{{skill:add--tasks-checklist/SKILL.md}}` over every
area report, recompute §1 Requirements Coverage from the merged set, and write `tasks.md` once, with the Edit tool: never `sed -i` or a shell variable.

```
IF A VALIDATOR REPORT HAS NOT RETURNED FOR EVERY DISPATCHED AREA:
  ⛔ DO NOT USE: Write on tasks.md
  ⛔ DO NOT: Merge a subset — §1 is derived state, and half the ticks recompute it wrong
  ✅ DO: WAIT-ALL, then merge — in TASKS MODE that is once, after the last area's validator
```

⛔ **Do NOT let a validator write `tasks.md`.** `@reviewer-agent` is read-only and is denied `Write`;
a run that expects it to tick leaves every item untouched, `SPEC_STATUS` permanently `INCOMPLETE`, and
STEP add-build.commit gate 2 (DEVELOPMENT and CORRECTION MODE) blocking the commit forever.

`SPEC_STATUS` for gate 2 below is the merged result: `INCOMPLETE` when ANY area reported it.

### STEP add-build.commit Commit the Batch [THE ONLY PLACE THIS COMMAND COMMITS]

**Read this sub-step top to bottom. The order IS the requirement — a commit that lands before validation
is a commit of unvalidated code, and it is worse than no commit because it looks like delivered work.**

**Gates 1 and 2 bind DEVELOPMENT and CORRECTION MODE only; in TASKS MODE they do not apply and count as held.
In TASKS MODE the commit gate is the build (gate 3) plus the task's own `Verify` command** — the area validator
runs once, after the area's last task, over the range these commits make (STEP add-build.validate), so it
cannot return before a task's commit.

Run the four gates below **in this order**, and only reach step 4 if 1, 2 and 3 all held:

1. **The area validator has RETURNED** *(DEVELOPMENT and CORRECTION MODE)*. Not "was dispatched", not "is
   running" — returned, with its report in hand. ⛔ IF no validator report exists for this batch: DO NOT
   commit. Go back to STEP add-build.merge-ticks.
2. **`SPEC_STATUS` is not `INCOMPLETE`** *(DEVELOPMENT and CORRECTION MODE)*. ⛔ IF it is: DO NOT commit.
   Implement the missing spec items or escalate, then re-validate.
3. **The build PASSED** *(every mode; in TASKS MODE also the task's `Verify` command exits 0)*. Pass the project
   build command (AGENTS.md), and the task's `Verify` in TASKS MODE, as `--verify` below: the script runs them
   first and stages nothing when one fails; a syntax check (`node --check`) is refused. A TDD test task's tests,
   written before their code, go as `--expect-red` instead: they must fail, and the script writes `red` for `{STATUS}`. In TASKS
   MODE pass `--tasks "${TASKS_FILE}"`: the task's own `Verify` must be one of the commands, never a filter of older
   tests; when it still needs a later task, pass it as `--partial`, alone if need be. When that `Verify` runs only
   the task's own layer, also pass the project's test command (AGENTS.md `validation_gates`) as `--partial`: a
   red suite then records `partial`, never `pass`.
   ⛔ ON `VERIFY_FAILED=`: DO NOT commit another way, and never chain a test run before it or pipe it through `tail`. Dispatch `@fix-agent` per the **Correction Dispatch** contract and return to this
   gate afterwards. `BUILD_STATUS: pass` is a fact the script observed, never one you assumed.
4. **NOW commit — and record the bracket.**

It runs each `--verify`, records `BATCH_BASE`, stages each given path (skipping an absent one), commits
with the trailers, records `HEAD` and appends each `--line` with `{BASE}..{HEAD}` filled in.

```bash
# --files: THIS batch's paths, the IMPLEMENTATION subagent's FILES_CREATED + FILES_MODIFIED.
# Not the validator's: it is read-only. _build/ ignores itself.
node .codeadd/scripts/batch-commit.cjs --feature-id "${FEATURE_ID}" --task-id "${TASK_ID}" \
  --verify "<build command>" --verify "<the task's Verify>" --tasks "${TASKS_FILE}" --subject "<type>(<scope>): <subject per add--commit>" --ledger "${LEDGER_FILE}" \
  --line "${TASK_ID}: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)" \
  --files ${AREA_FILES}
```

With one batch, `BASE` equals the STEP add-build.handoff-by-path pre-dispatch `BASE`; with several
it does not. A task that changes no file (validation only) passes `--no-change` and no `--files`: an empty
commit with the trailers. Never edit a file to have a diff. Deferred minors are more `--line`s. `--task-id` is one task: the script refuses a range. Exit 1 after the commit is a refused ledger line: append it
with `build-ledger.cjs` and the printed hashes.

In TASKS MODE the tail reads `validation at area end` in place of `review clean`: the validator has not run
yet, and the line must not claim it did. The area's own `<area>: validated (…)` line is what records it.

- **Message** follows `{{skill:add--commit/SKILL.md}}`'s Conventional Commits logic and its Staging Rules.
- **Trailers are mandatory:** `Task-Id:` (the `tasks.md` id, or the area name in DEVELOPMENT / CORRECTION
  MODE, where there are no task ids) and `Feature-Id:`. They are what joins the ledger, the commit and
  `tasks.md` later.
- **One commit per batch** — one `tasks.md` task in TASKS MODE, one area dispatch otherwise, and
  **one cross-area commit for a whole fix wave**. `@fix-agent` is a single dispatch spanning every
  area its rows touch (Correction Dispatch), so its output is one batch: stage the union of its
  `FILES_MODIFIED` and commit once. ⛔ DO NOT split a wave's diff into per-area commits — the areas
  were fixed together against one ordering, and `review-package.cjs` packages `FIX_BASE..HEAD` for
  STEP add-build.re-review as one range.
- **The e2e batch (`qa-pipeline`) is the one batch outside an area dispatch.** After the `E2E Spec Authoring (qa-pipeline)` section's report, its authored spec paths and each `screens.json` are staged BY PATH and committed once, by `batch-commit.cjs` without `--task-id`. It carries `Feature-Id` and no `Task-Id`. Gates 1 and 2 count as held — every area validator returned before that dispatch — and the gate is the build green plus the specs green. Its ledger line is `e2e: complete (…; commits BATCH_BASE..HEAD)`, never a `T0N` line.
- ⛔ **Never `git add -A` here, and never reuse one `BASE` across several commits.** Both break the same
  way, and only when more than one batch exists — the normal case, since STEP add-build.dependency-order dispatches each in-scope
  area in turn and each one commits. `git add -A` on the first area sweeps the second area's files into that commit,
  leaving the second commit empty and its `${BATCH_BASE}..${HEAD}` range empty too — and
  `review-package.cjs` exits 2 on an empty range, so the fix loop would have nothing to review.
- ⛔ **`${AREA_FILES}` comes from the validator's report, never from a glob.** A glob cannot tell this
  area's files from its sibling's, which is the failure this block exists to prevent.
- **The ledger line carries `BASE..HEAD` and `BUILD_STATUS`.** A `complete` line without the bracket is
  not a resume marker, because nothing can reconcile it against `git log`.

⛔ DO NOT commit from any other step, and DO NOT let a subagent commit. Every git write in this command
lives here, so there is exactly one place to check that validation came first.

### STEP add-build.validation-gates Validation Gates Tick (END OF BUILD)

After ALL area validators return AND build verification passes, run the **Validation Gates Procedure** from `{{skill:add--tasks-checklist/SKILL.md}}`. This performs the final write to `tasks.md` (§5 ticks + final §1 recompute).

**Hard requirement:** every gate command listed in AGENTS.md `validation_gates` MUST be invoked via Bash in this session. Tick `[x]` only when the most recent invocation exited 0 (after fixing touched-file failures). Tick `[!]` when touched-file failures persist after a fix attempt. Append untouched-file failures to `### Known Issues` (cap 10 + `+N more`).

**Migration nudge:** if AGENTS.md has no `validation_gates` block, emit the one-line nudge and skip this sub-step (no gates to enforce).

**CRITICAL:** Pass FILES_CREATED and FILES_MODIFIED from each implementation subagent to its validator.
<!-- slot:qa-pipeline.e2e-dispatch fallback="fallbacks/empty.md" -->
<!-- feature:qa-pipeline:e2e-dispatch -->
<!-- /feature:qa-pipeline:e2e-dispatch -->
<!-- /slot:qa-pipeline.e2e-dispatch -->

---

## STEP add-build.correct: Routed Correction Contract

`/add-review` emits every finding class — code review, spec compliance, build
failures, red validation gates, and QA judgement — as rows in one `## Fix Routing`
table on `review-NNN.md`. This command is the only thing that applies them.

**Applies whether or not the `qa-pipeline` feature is enabled.** The review writes
`## Fix Routing` from its ungated base body, so the correction contract cannot be
feature-gated either.

### STEP add-build.consume Consume

Read `## Fix Routing` from the **highest** `.codeadd/docs/features/${FEATURE_ID}/review-NNN.md`.

**Split the rows BEFORE any dispatch.** Small findings do not extend the loop:

| Rows | Do |
|---|---|
| route `formatter` | Run the formatter, below. Done before `FIX_BASE` is recorded, so its batch stays out of the fix diff |
| every other `minor` or `polish` row, including the `lint` gate rows `/add-review` writes as `minor` | Not dispatched. One `T0N: minor (deferred): <ID> <symptom>` ledger line each (the area name stands in for `T0N` here, as in the fix-round lines) and annex outcome `deferred` |
| every other row | One `@fix-agent` wave, below |

⛔ A `blocker` or `major` row is never deferred, whatever its route. Only `minor`, `polish` and `lint` rows are.

**The formatter.** Take the `format` gate's command from AGENTS.md `validation_gates` and run its mutating
form ONCE, limited to `TOUCHED_FILES` (git diff --name-only against the merge-base with the main branch) passed as file arguments replacing the check command's path argument
(`dotnet format --include`) — except the `npm run` row, which takes no file list and runs over the whole script.
Only these five forms are derivable:

| Check form in AGENTS.md | Mutating form |
|---|---|
| `prettier --check` | `prettier --write` |
| `ruff format --check` | `ruff format` |
| `gofmt -l` | `gofmt -w` |
| `dotnet format --verify-no-changes` | `dotnet format` |
| `npm run <x>:check` | `npm run <x>`, only when `package.json` declares `<x>` |

Commit the result as one batch through STEP add-build.commit, then re-run the `format` gate. Green → annex
outcome `resolved`, `Evidence` `formatter`. No derivable mutating form, or still red → annex outcome `deferred` and a
`minor (deferred)` ledger line. ⛔ DO NOT invent a mutating form outside the table.

**Rows left after the split are the wave.** No rows left → no `@fix-agent` and no re-review: go to STEP
add-build.resolution. Otherwise the rows are worked in the table's given order, respecting `Blocked by` — **by the
agent, which is why it receives them whole.** Collect `AREAS` from the rows themselves. **Record
`FIX_BASE`, the hash `git rev-parse HEAD` prints when run alone, before the dispatch** — a wave's re-review and its ledger ranges cannot run without it. Dispatch
**ONE** `@fix-agent` for the wave per the **Correction Dispatch** contract, with the tracked
`ATTEMPT` and, at round 3 only, the escalated `MODEL`.

**Every row dispatched to the agent is fixed — no pre-fix confidence check.** `/add-review`'s `Confidence` field,
where a reviewer reported one, is not consumed here. This dispatch stays "one wave, one fix", the same
rule `add--review-discipline` states for the review side; STEP add-build.re-review's re-review is what verifies the fix
afterward, not a gate before it.

<!-- slot:qa-pipeline.qa-fix fallback="fallbacks/empty.md" -->
<!-- feature:qa-pipeline:qa-fix -->
<!-- /feature:qa-pipeline:qa-fix -->
<!-- /slot:qa-pipeline.qa-fix -->

### STEP add-build.re-review Scoped Re-Review (after every fix round with a reviewer-sourced row) [HARD GATE]

**A fix that compiles and misses the finding passes today. This is the step that catches it.**

**A build-only round skips this step** (Correction Dispatch defines it): its rows are compile errors and
`BLOCKED` entries, which the build and the tests already judge. Write its `build-only` ledger line instead and go on.

After `@fix-agent` returns and its batch is committed (STEP add-build.commit), package the **fix diff only** and
re-dispatch the reviewer:

```bash
node .codeadd/scripts/review-package.cjs "${FIX_BASE}" HEAD "${FEATURE_DIR}/_build"
```

It prints `PACKAGE=`, `COMMITS=` and `FILES=`, and **exits 2 on an empty range** — an empty package is how
a reviewer gets dispatched against nothing and returns "looks fine". ⛔ On exit 2, DO NOT dispatch and DO
NOT mark the round re-reviewed: an empty range means the fix produced no commit, which is itself the
finding.

**DISPATCH AGENT: `@reviewer-agent`** [read-only] with:

| Field | Content |
|---|---|
| `MODE` | `re-review` — **explicit, never omitted**; an absent `MODE` is a full task review |
| `REVIEW PACKAGE` | the path `review-package.cjs` printed |
| `OPEN FINDINGS` | the findings from the previous review, verbatim, with their ids |
| `TASK_DOCUMENTS` | the same docs the implementation subagent received |

It returns one verdict per open finding — `ADDRESSED` or `NOT ADDRESSED` — plus `NEW_BREAKAGE` **scoped to
the fix diff only** and `DEFERRED_MINORS`. Deferred minors go to the ledger as
`T0N: minor (deferred): <one line>` and **never extend the loop**; a re-review that grows new blocking
findings every round is a loop that never ends.

Append one ledger line per round, before the next round starts, its deferred minors in the same call:

```bash
node .codeadd/scripts/build-ledger.cjs "${LEDGER_FILE}" --lines \
  "${TASK_ID}: fix round ${ATTEMPT}/3 (${N_ADDRESSED} addressed, ${N_OPEN} open; commits ${FIX_BASE}..${HEAD})"
```

- **`NOT ADDRESSED` findings stay open** and go into the next round's `ROUTED_ROWS` — the round counter
  advances, `MAX_ATTEMPTS` stays 3, and round 3 carries the escalated `MODEL`.
- **All `ADDRESSED`** → the task is done; write its `complete` line.
- **At the cap with findings still open** → the breaker in **Correction Dispatch**: rule each one, record
  the `Ruling:` line, continue.

⛔ A fix round with a reviewer-sourced row and no `fix round N/3` ledger line naming its re-review is an
**unverified fix**, whatever the build says. STEP add-build.comply's Compliance Gate refuses completion on
exactly that. A `(build-only …)` line needs no re-review, and is accepted by the gate on its own.

### STEP add-build.resolution Resolution annex (write-back)

**After the last round of a routed correction, run the Validation Gates Procedure** from `{{skill:add--tasks-checklist/SKILL.md}}` — the same one STEP add-build.validation-gates runs — so the gates run on the fixed tree. A `lint` or `format` failure left by a row this run deferred stays in `### Known Issues`; it is not fixed here and does not reopen the loop. A run with no `@fix-agent` round runs it too.

After the fix wave, append to the SAME `review-NNN.md` you consumed:

```markdown
## Resolution Annex

| ID | Route | Outcome | Evidence | Test | Files | Note |
|----|-------|---------|----------|------|-------|------|
| <finding id> | <agent or formatter> | resolved / failed / not-mine / disputed / deferred | <file:line> | <test path or none> | <paths> | <one line> |
```

`Evidence` and `Test` come from the `[evidence: file:line; test: …]` of the re-review line for that finding; a formatter row carries `formatter` and `—`; a `deferred` row, and a row whose round has no re-review line, carry `—` in both.

- **Append-only.** Add rows for the IDs this wave touched; NEVER rewrite or remove an existing row, and never re-add an ID already present.
- Set the document's frontmatter `status: finalized` **exactly once**, when the wave completes. A second annex write on an already-finalized document adds its new rows and leaves `status` alone.
- Report IDs exactly as `## Fix Routing` gave them — a renamed ID cannot be matched back to its row.

⛔ IF the highest `review-NNN.md` has no `## Fix Routing` section:
  ⛔ DO NOT guess a dispatch
  ⛔ DO NOT fall back to grouping findings by severity
  ✅ DO tell the user to run `{{cmd:add-review}}`, which writes a fresh report carrying routes

---

## Final Review

**Runs once per delivery unit, after its last area and before STEP add-build.comply.** `add--review-discipline` owns it — **LOAD `{{skill:add--review-discipline/SKILL.md}}`** and follow **The Build's Final Review**: the
`MODE: feature` dispatch, the conditional OWASP pass, one fix wave, and the `Final review:` ledger line with the
`Final review head:` line after it. Pass ${FEATURE_SKILLS_AUDIT} (if not `none`) to MODE: feature. On the epic's last subfeature, run the **DELTA pass** from the epic chapter (`### Epic only`) first; its findings join this review.

**After a CORRECTION run, dispatch nothing new — unless the scope check below fails.** STEP add-build.re-review's re-review is this run's review: write
the verdict from it in the `Final review: <verdict> (after review-NNN)` grammar (`build-ledger.cjs` refuses any other), plus its `Final review head:` line — all `ADDRESSED` → `passed`, open non-blockers → `ruled N`, an open blocker →
`blocked N` with its `Blocker suggestion:` lines. Without the line, the review STEP add-build.correct answered stays
the newest verdict and `/add-done` blocks on it.

**Scope check — before taking the re-review verdict.** `FIX_FILES` is every file changed across the ranges of this run's
`fix round` ledger lines; the formatter batch is excluded. `SCOPE` is every path in the `File` cells of the dispatched
rows (a cell with several paths is split on `,`; an empty cell adds nothing) plus each path's directory. The fix is
out of scope when a `FIX_FILES` entry is neither in `SCOPE` nor inside one of its directories and is not a test
file (its path contains `test`, `spec` or `__tests__`), or when `git diff --shortstat` over those ranges exceeds
**300 changed lines** (insertions plus deletions). Out of scope → run the normal review (the exception below). In
scope → the re-review verdict, as above.

**No `@fix-agent` round ran** — every row was deferred or fixed by the formatter: dispatch no reviewer. The "no round was
re-reviewed" exception does NOT apply, because the formatter batch and the deferrals are not rounds. Write
`Final review: passed (after review-NNN)` and its `Final review head:` line. Such a run holds no `blocker` or
`major` row by construction, since those are always dispatched.

**Exception — run the normal review above instead when the scope check failed, when the
last fix round was build-only, or when no round was
re-reviewed.** A build-only round changed code that no re-review read, so a verdict taken from an earlier
re-review would cover code it never saw. The normal review packages the unit's whole range, which includes that fix.

```
IF THE LEDGER HAS NO `Final review:` LINE FOR THIS RUN:
  ⛔ DO NOT: Go to STEP add-build.comply or ## Loop End
  ✅ DO: Run this step
```

---

## STEP add-build.comply: Coordinator Compliance Gate [HARD STOP]

DO NOT report completion without executing this step.

1. Re-read TASK_DOCUMENTS to extract RF/RN list
2. Cross-reference each RF/RN against FILES_CREATED/FILES_MODIFIED **and against the ledger + `git log`** —
   the coordinator is the only actor holding both the full spec and the full ledger
3. Quick-read implementation files to confirm requirement exists in code
4. IF any RF/RN missing: list items → dispatch `@fix-agent` (routed rows = the missing RF/RN, with the tracked `ATTEMPT`) → re-run gate
5. **Close check [REFUSAL]:** run `node .codeadd/scripts/close-check.cjs "${LEDGER_FILE}"`. It compares `tasks.md` with the
   ledger, after the Final Review: every task's `complete` line and tick, every area's `validated` line (with `tdd-pipeline`, its `tests` line), every
   fix round's re-review (a `build-only` round needs none; any other fix round without one is unverified). ⛔ On `CLOSE=missing` do what each `MISSING=` line says, then re-run this gate.
6. IF ALL RF/RN covered and `CLOSE=ok`: proceed to STEP add-build.integrate

---

## STEP add-build.integrate: Integration Verification

1. **Contract Adherence:** Endpoints, events, commands match plan
2. **Build Verification:** Run project build command (see AGENTS.md)
<!-- slot:tdd-pipeline.verification+tdd-pipeline.coverage fallback="fallbacks/empty.md" -->
<!-- feature:tdd-pipeline:verification -->
<!-- /feature:tdd-pipeline:verification -->
<!-- feature:tdd-pipeline:coverage -->
<!-- /feature:tdd-pipeline:coverage -->
<!-- /slot:tdd-pipeline.verification+tdd-pipeline.coverage -->

**CRITICAL:** Code MUST compile 100%. Fix errors before proceeding.

---

## STEP add-build.mutate-docs: Mutate Docs + Validation Gate

**IF implementation requires updating `plan.md` or `about.md`:**

1. READ the full existing doc (idempotency check)
2. Capture immutable fields: `id: [NNNN]F`, `created:`, `type:`
3. Preserve valid content → only complement new findings
4. Bump `updated:` to today
5. Apply schema validation gate from `{{skill:add--doc-schemas/SKILL.md}}`

For EACH mutated doc, execute the validation gate (schema: `feature-plan` or `feature`). Verify immutables preserved. DO NOT advance to STEP add-build.log until gates return PASS.

Reference: **cache documental** rule from `{{skill:add--doc-schemas/SKILL.md}}`

---

## STEP add-build.log: Log Iteration + Checkpoint

**16.1 Log Iteration (MANDATORY before user notification):**

Check if `.codeadd/docs/features/${FEATURE_ID}/iterations.jsonl` exists. If not, create empty file. Append entry:

```bash
node .codeadd/scripts/log-jsonl.cjs ".codeadd/docs/features/${FEATURE_ID}/iterations.jsonl" "<TYPE>" "/dev" '"slug":"<SLUG>","what":"<WHAT max 60 chars>","files":["<file1>","<file2>"]'
```

IF `HAS_EPIC=true`, add `"sf"` field: `"sf":"${EPIC_CURRENT_SF}"`

**Types:** `add | fix | refactor | test | docs`

**16.2 Close the ledger for this run (MANDATORY):**

By the time this step runs the ledger must already hold **one line for every event of this run** — every
task, every fix round, every deferred minor, every parked finding and every ruling. This sub-step is where
you verify that, not where you write them in bulk after the fact; a ledger written from memory at the end
is the conversation again, which is the thing the ledger replaced.

Walk the run and confirm one line exists for each of:

| Event | Ledger line shape |
|---|---|
| pre-flight scan | `Preflight: <row>` — one per pair and per task, plus a `Ruling:` per conflict |
| task completed | `T0N: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)`, passed to `batch-commit.cjs` exactly so (a `T-TEST-NN` task too: the script writes `red`) — in TASKS MODE the tail reads `validation at area end` |
| TASKS MODE: area validated | with `tdd-pipeline` first `<area>: tests ({ADDED} added, commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})` through `batch-commit.cjs`; then `<area>: validated (commits AREA_BASE..HEAD, N violations, SPEC_STATUS=<value>)` — once per area, after its last task |
| fix round | `T0N: fix round N/3 (X addressed, Y open; commits FIX_BASE..HEAD)` |
| fix round, build-only (`E2E` in place of `T0N` for an e2e wave) | `T0N: fix round N/3 (build-only — build green, tests green; commits FIX_BASE..HEAD)` |
| e2e dispatch (`qa-pipeline`) | `e2e: complete (N surfaces, P passing; commits BATCH_BASE..HEAD)` — once per delivery, written by the `E2E Spec Authoring (qa-pipeline)` section; absent when `qa-pipeline` is off or no surface was in scope |
| deferred minor | `T0N: minor (deferred): <one line>` |
| parked finding | `T0N: parked — <finding> — Ruling: <decision> — <why> — <cost if wrong>` |
| final review | `Final review: <verdict> (after review-NNN)`, then `Final review head: <sha>` — written by `## Final Review` |
| ruling | `Ruling: <what you decided> — <why> — <what it costs if wrong>` |
| subagent failure | `T0N: failed — <error excerpt>` |

Append any missing line now with `node .codeadd/scripts/build-ledger.cjs`, and say in the completion report
that it was appended late. ⛔ DO NOT hand-edit the ledger and ⛔ DO NOT rewrite its identity header — the
script owns both, and a ledger whose identity changes mid-build cannot be trusted.

**16.3 Checkpoint Tag — NOT created here (MANDATORY):**

⛔ DO NOT create a `checkpoint/*` tag in this step. **There is exactly ONE place a checkpoint tag is
created: `## The Checkpoint Sequence` in the epic chapter, run from `## Loop End`.** The reason is ownership, not
absence.

`/add-build` commits per batch (STEP add-build.commit), so a tag created here would point at real work — that is
precisely why the prohibition has to be stated as ownership. A `checkpoint/*` tag does not mean "code was
committed"; it means **this subfeature converged**, and convergence is decided by the gate run
(`converge-gates.cjs`) inside the Checkpoint Sequence, after `## Final Review`. A tag created here,
before that review, would put the same tag name on a commit nobody reviewed, and `done.cjs --merge`'s
checkpoint cleanup deletes by name — it cannot tell the two apart.

Until the sequence runs, `status.cjs`'s `LAST_CHECKPOINT` correctly reports nothing — and **that silence
is the signal that this subfeature has not converged.** Commits on the branch prove work happened; only
the tag proves it converged.

**16.4 epic.md is NOT updated here.** `## The Checkpoint Sequence` flips the row and writes its
`checkpoint` cell in one edit, and every delivery mode now reaches it. Flipping it here would move
`status.cjs`'s `EPIC_CURRENT_SF` to the next subfeature before this one converged.

---

## Loop End

**Reached right after `## Final Review`, or after a correction run's verdict — on every delivery
mode, with no user input.** `--loop-end [SFxx]` is the same entry for a resume. It closes one delivery
unit: the subfeature `SFxx` on an epic (from the argument, else `EPIC_CURRENT_SF`), or the whole
feature. It implements
nothing and dispatches no implementer.

1. **Not an epic** → run the gate script once, un-scoped, and read its `KEY=VALUE` lines — never re-derive
   a gate by hand: `node .codeadd/scripts/converge-gates.cjs ".codeadd/docs/features/${FEATURE_ID}"`.
   `GATES_OK=5/5` → the feature converged, go to STEP add-build.publish. Anything short of `5/5` →
   exit BLOCKED naming each gate that is not `ok` (a `skipped` gate is a pass, not named) (with `GATE_REVIEW_DETAIL` / `GATE_COVERAGE_DETAIL` when
   present), then go to STEP add-build.publish, which prints them before its question. A simple feature has
   no checkpoint, and the script is a read-only diagnosis: it adds no ledger line.
2. **Epic, and `SFxx` is the last subfeature whose row is not `done`** → run `## The Checkpoint
   Sequence`, then the epic-wide gate, both in the epic chapter (`### Epic only`). The DELTA pass already ran, inside `## Final Review`.
3. **Epic, other rows still pending** → run `## The Checkpoint Sequence` only.
4. **If the sequence exited BLOCKED** → go to STEP add-build.publish and print why before the question. The epic does
   not advance.
5. **If the sequence landed and rows are still pending**, per `EPIC_DELIVERY`:

<!-- slot:agent-mode.checkpoint-route fallback="fallbacks/agent-mode.add-build.checkpoint-route.md" -->
<!-- feature:agent-mode:checkpoint-route -->
<!-- /feature:agent-mode:checkpoint-route -->
<!-- /slot:agent-mode.checkpoint-route -->

6. **If no row is pending any more** → go to STEP add-build.publish.

### Epic only: DELTA pass, Checkpoint Sequence, epic-wide gate

**On an epic, read `{{skill:add--subagent-driven-development/references/add-build-epic-close.md}}` before `## Final Review` of the last subfeature and before `## The Checkpoint Sequence`, and follow it.** A simple feature never reads it.

---

## STEP add-build.publish: Publish [STOP]

**⛔ GATE:** A push to a shared remote is a side effect outside this working tree. ASK.

**This step runs only from `## Loop End`**, after the final review, on every delivery mode.

**Stop kind — decided by whether a PR exists, not by the marker** (`{{skill:add--delivery-mode/SKILL.md}}`). The
ledger says it: a `Publish: pr-opened` or `pr-updated` line names this branch's PR. ⛔ Run no `gh` command before the
question; a headless engine denies it.

| State | Kind |
|---|---|
| No `Publish: pr-…` line yet | **deciding**, in every state. On an automatic delivery this question is where the delivery ends |
| The ledger names a PR | **confirming** — push and report the PR updated |

**Before asking, print what is still open.** The ledger's last `Final review:` line with its
`Blocker suggestion:` lines, and every `Ruling:` it left; when `/add-review` ran after it, the
unresolved rows of that review's `## Fix Routing` instead; and any gate `## Loop End` or the
Checkpoint Sequence reported as not `ok`. The user answers the question with them in view — they
are never fixed silently and never dropped.

**Pushing publishes the checkpoint tags with the branch.** Wherever a row below pushes, push the local
`checkpoint/${FEATURE_ID}-*` tags in the same step:
`git push -u origin <branch> $(git tag -l "checkpoint/${FEATURE_ID}-*")`.

The answer is RECORDED, not only acted on. `{{cmd:add-done}}` reads it to tell a
deliberate local merge apart from a build that never reached this step — two
states that need different behaviour, and which `gh pr view` alone cannot
separate.

| Condition | Do | Ledger line |
|---|---|---|
| Current branch is `main` or `master` | Do NOT offer. Report that the work is committed and needs a branch | `Publish: on-main — nothing offered` |
| After a yes, `gh auth status` fails | Push the branch only, and say no PR was opened | `Publish: no-gh — pushed` or `Publish: no-gh — local` |
| The ledger names a PR, or `gh pr create` says one exists | Do NOT ask. Push, and say the existing PR was updated | `Publish: pr-updated <url>` |
| Otherwise, the user says yes | `git push -u origin <branch>`, then write the PR body with the file-write tool to `.codeadd/.temp/<random-slug>.md`, run `gh pr create --body-file <file>` and delete the file, as in the publish recipe of `/add-pull-request`. Report the URL | `Publish: pr-opened <url>` |
| Otherwise, the user says no | Nothing is pushed | `Publish: declined — local merge` |

The question is recorded before it is asked, in its own call, and the answer only after the user
replies. The script refuses an answer with no question before it:

```bash
node .codeadd/scripts/build-ledger.cjs "${LEDGER_FILE}" "Publish asked: push <branch> and open a PR"
# ask, and WAIT; then, in a later turn:
node .codeadd/scripts/build-ledger.cjs "${LEDGER_FILE}" "Publish: declined — local merge"
```

```
IF THE CURRENT BRANCH IS main OR master:
  ⛔ DO NOT USE: Bash for git push
  ⛔ DO NOT: Offer the question at all
  ✅ DO: Report that the work needs a branch before it can be published

IF THE USER HAS NOT ANSWERED:
  ⛔ DO NOT USE: Bash for git push
  ⛔ DO NOT USE: Bash for gh pr create
  ✅ DO: Ask, and WAIT
```

⛔ **The line is appended on EVERY path, including the three where nothing was
pushed.** A missing line is what `{{cmd:add-done}}` reads as *nobody asked*, and it
answers that by asking. A silent decline would re-ask a question the operator
already answered.

⛔ **This step never merges.** It opens a PR and stops. The merge belongs to
`{{cmd:add-done}}`, behind its own gates.

---

## STEP add-build.complete: Completion (Inform user based on mode)

**Commit the docs first.** The ledger, `iterations.jsonl`, `tasks.md` and every other document this build wrote under `.codeadd/docs/` are committed once more, here at the end, before the report — `{{skill:add--doc-schemas/SKILL.md}}` → Docs Branch: `node .codeadd/scripts/docs-branch.cjs commit "<what changed>"`.

**LOAD `{{skill:add--final-report/SKILL.md}}`.** It owns the seven blocks, the banned phrasings and
the self-check. Emit the report FIRST — the rulings table, the ledger path and the next command all
come after it, never in front of it.

Fill the blocks from this build:

- **`What was delivered`** — one line per unit of work, grouped by area, each pairing the concrete
  change with the file it lands in.
- **`How it works`** — what the built feature does now, for a reader who did not watch the run.
- **`Files touched`** — split by verb. The Deleted row is written even when it reads "none".
- **`⚠️ Needs your attention`** — anything deleted, anything touching auth, billing or a migration,
  and the one or two places the work is most likely to have gone wrong.

Then, after the seven blocks and before any metadata, print STEP add-build.rulings-i-made and STEP add-build.next-command below — whole, in their
own shape. Then apply STEP add-build.handoff, which runs last because the offer comes after the metadata.

**Metadata last:** feature ID, files summary (per area count), build status (BLOCKED, not complete,
when `## Loop End` exited BLOCKED), and the ledger path with its commit brackets.

### STEP add-build.rulings-i-made "Rulings I made" [MANDATORY — EXHAUSTIVE, NOT REPRESENTATIVE]

**Every ruling reaches the human.** Grep the ledger for every line containing `Ruling:` — pre-flight
conflict rulings and cap rulings alike — and reprint **all of them**, in the order they were made:

```bash
grep -n 'Ruling:' "${LEDGER_FILE}"
```

```markdown
## Rulings I made

| # | Ruling | Why | Costs if wrong |
|---|--------|-----|----------------|
| 1 | T02's name wins for `UserDto.fullName` | plan.md Architecture Decisions names it | a rename in T05 |
| 2 | Shipped without the null guard the reviewer wanted | the caller already guards | a crash |
```

- **Exhaustive.** If the ledger holds a ruling, this section holds it. A ruling that stays in the ledger
  and never surfaces is a decision made in secret, and the whole mechanism becomes decorative.
- **Every row carries all three parts** — decision, why, cost-if-wrong. The cost column is what makes a
  ruling reviewable: a human reading "the caller already guards" cannot tell whether to check it; a human
  reading "costs a crash if wrong" can. ⛔ A row with an empty cost cell is a defect — go back to the
  ledger line and supply it, or re-open the finding.
- **Zero rulings is a valid outcome and is stated, not omitted:** "Rulings I made: none — no conflict and
  no finding reached the cap." Silence reads as "the section was skipped".

Also surface, from the same ledger: deferred minors (count + one line each), parked findings,
and any subagent failure line. These are not rulings and go in their own short list.

### STEP add-build.next-command Next command

**On `confirm`, name the next activity in prose, with its feature or subfeature scope; do not print
the full invocation.** On `automatic`, print the complete invocation and follow it. The copyable
instruction block on `confirm` waits for the user's acceptance.

- After `## Loop End` → the step it reached: `/add-plan ${FEATURE_ID}` for the next subfeature, or,
  past the publish question, `/add-done`
- `Final review: blocked N` → each `Blocker suggestion:` command

<!-- slot:qa-pipeline.next-command fallback="fallbacks/empty.md" -->
<!-- feature:qa-pipeline:next-command -->
<!-- /feature:qa-pipeline:next-command -->
<!-- /slot:qa-pipeline.next-command -->

**Stop kind — confirming.** The report describes work the approval already covered. On `automatic`,
print the report and the line, then follow the next command from its first step, as
`add--delivery-mode` describes. The build never runs `/add-review` for you.

### STEP add-build.handoff Offer the continuation — `confirm`

<!-- slot:agent-mode.offer fallback="fallbacks/agent-mode.add-build.offer.md" -->
<!-- feature:agent-mode:offer -->
<!-- /feature:agent-mode:offer -->
<!-- /slot:agent-mode.offer -->

**The documents the block points at**, each with the role it plays:

| Document | Role in the next activity |
|---|---|
| `.codeadd/docs/features/${FEATURE_ID}/plan.md` | The tasks this build implemented against, and the ones still open |
| `${LEDGER_FILE}`, resolved to the actual feature or subfeature `build-ledger.md` | The rulings and latest `Final review:` verdict, including what `/add-done` reads |
| {{skill:add--delivery-mode/SKILL.md}} | Which stops the next command waits at |

---

## Skip Planning for Simple Features

For simple features (single field, small UI change):
1. Skip `/plan` command
2. Go directly from `/feature` to `/dev`
3. Implement from `about.md` and `discovery.md`

---

## Example: Development Mode (2+ areas = SUBAGENTS)

```
# User executes: /dev
# Agent detects: F0003-user-preferences active, plan.md with pending tasks

"Detected Mode: DEVELOPMENT
Feature: F0003-user-preferences
Context: Implementing tasks from plan.md

## Execution Decision
**Areas identified:** Database, Backend, Frontend
**Count:** 3
**Strategy:** SUBAGENTS
**Justification:** 3 areas = mandatory subagents

Dispatching subagents..."
```

---

## Error Handling

| Error | Action |
|-------|--------|
| No feature detected | Inform user to run /feature first |
| Dependency not met (Epic) | Block and inform which feature must complete first |
| Build fails after implementation | Dispatch `@fix-agent` with the error output as `ROUTED_ROWS` + `BUILD_ERRORS` |
| Build fails after validation | Dispatch `@fix-agent` with validator output + build errors |
| `@fix-agent` exhausted `MAX_ATTEMPTS`, findings still open | THE BREAKER: rule each open finding into the ledger (`Ruling:` format, STEP add-build.ruling-format) and continue. Do NOT stop the session — in every delivery mode |
| `@fix-agent` exhausted `MAX_ATTEMPTS`, build still red | Report unresolved rows and last errors; STOP (**deciding**, in every state). The BUILD GATE is not a finding to rule on. Never advance as if the build passed |
| `review-package.cjs` exits 2 (empty range) | The fix produced no commit — that is the finding. Do NOT dispatch the re-reviewer against nothing; re-open the round |
| Ledger and `git log` disagree | git wins for what EXISTS, the ledger wins for what was DECIDED. Record the reconciliation as a ledger line |
| >4 areas detected | Dispatch them one at a time in the STEP add-build.dependency-order dependency order. There is no parallel group to split into |
| No plan.md or about.md | Inform user to run /feature or /plan first |
