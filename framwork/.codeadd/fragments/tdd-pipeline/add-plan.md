<!-- uses:
- skill: add--test-specification
-->

<!-- section:step-list -->
STEP tdd-pipeline.test-spec: Generate contract test cases
<!-- /section:step-list -->

<!-- section:step9 -->

---

## STEP tdd-pipeline.test-spec: Test-Spec Subagent (AFTER area subagents)

**When to create:** ALWAYS — runs after all area subagents complete.

**One specialist selected** (STEP add-plan.analyze-scope): ⛔ read {{skill:add--test-specification/SKILL.md}} first, whole (it is short): its rules decide how many cases each RF and RN gets. Then write `plan-test-spec.md` yourself, from the task and output format below, and dispatch nothing.

**MANDATORY:** Load skill BEFORE dispatch: {{skill:add--test-specification/SKILL.md}}

**Dispatch prompt:**
```
You are the TEST SPECIFICATION SPECIALIST for feature ${FEATURE_ID}.

## MANDATORY: Load Skill
READ: {{skill:add--test-specification/SKILL.md}} — follow ALL rules.

## MANDATORY: Self-Bootstrap Context (FIRST STEP)
Execute BEFORE any other action:

1. Run: node .codeadd/scripts/status.cjs
2. Parse FEATURE_ID from output
3. Read feature docs IN ORDER:
   - .codeadd/docs/features/${FEATURE_ID}/about.md (PRIMARY — RFs, RNs, RNFs)
   - .codeadd/docs/features/${FEATURE_ID}/discovery.md
4. Read area planning outputs (contracts):
   - .codeadd/docs/features/${FEATURE_ID}/plan-database.md (if exists — entities, tables)
   - .codeadd/docs/features/${FEATURE_ID}/plan-backend.md (if exists — endpoints, DTOs, commands)
   - .codeadd/docs/features/${FEATURE_ID}/plan-frontend.md (if exists — pages, components)

## Your Task
Generate contract test cases derived from RFs/RNs in about.md + technical contracts from plan-*.md files.

Rules:
- Tests validate CONTRACT (input/output), NEVER internal implementation
- Each RF generates at least 1 test case
- Each RN generates positive AND negative test cases
- Case IDs are C01, C02… (never T01, which names a plan task); one test per case, its name starting with the case ID
- A behaviour that must stay unchanged is a case only with a real test that asserts it (a comment or an empty test is refused at commit); otherwise leave it out of the cases
- Use nomenclature: [area]-[RF/RN]-[scenario]
- Map test cases to test files

## Output Format
Write to: .codeadd/docs/features/${FEATURE_ID}/plan-test-spec.md

Use the EXACT format from the {{skill:add--test-specification/SKILL.md}} skill:

## Test Specification

### Contract Tests (from RFs/RNs)

| ID | Test Case | Area | RF/RN | Input | Expected Output | Verify |
|----|-----------|------|-------|-------|-----------------|--------|
| C01 | [max 10 words] | [backend/frontend/database] | [RF/RN ID] | [request/action] | [response/result] | [assertion] |

### Test File Mapping

| Area | Test File | Test IDs |
|------|-----------|----------|
| [area] | [path] | [C01, C02...] |

### Coverage vs Requirements

| RF/RN | Test Cases | Status |
|-------|------------|----------|
| [RF01] | [C01, C03] | ✅ |

## Rules
- NO implementation code — only test specifications
- Coverage vs Requirements MUST show 100%
- Keep under 40 lines
- Test cases are CONTRACTS: what goes in, what comes out
```

**⛔ DO NOT skip this subagent. Test specs are MANDATORY for TDD pipeline.**
<!-- /section:step9 -->
