# /add-build chapter: CORRECTION MODE

Read when STEP add-build.mode output is `CORRECTION`. It covers the investigation and the fix. Then go to STEP add-build.validate.

### CORRECTION MODE

> Activated when: Feature implemented + user describes problem/bug

#### C1: Bug Investigation (Autonomous)

1. **Extract** from user message: bug description, error messages, area (frontend/API/worker), repro steps
   - If critical info missing: Ask ONE consolidated question
2. **Load context**: about.md, discovery.md, plan.md (if HAS_PLAN), ARCHITECTURE_REF
3. **Identify files** from plan.md and `CHANGED` output (STEP add-build.context) likely involved in the bug
4. **Investigate root cause**: READ files → TRACE flow → COMPARE with contracts → CHECK business rules → IDENTIFY specific root cause

#### C2: Fix Implementation

- Fix root cause, not symptom. Follow existing code patterns. Add defensive checks if needed.
- **Frontend fixes:** FIRST load skill `add--ux-design`, follow all patterns, Grep skill docs for relevant components/styling/animation. Read design-system.md if exists.
- **CRITICAL:** Code MUST compile 100%. Fix errors before proceeding.
- **One commit per area dispatch**, at STEP add-build.commit and not before — a correction has no task ids either.
  Record `BASE` before the fix dispatch and the ledger line carries the `BASE..HEAD` bracket.
