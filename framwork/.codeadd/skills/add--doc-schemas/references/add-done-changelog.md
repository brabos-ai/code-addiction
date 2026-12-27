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
