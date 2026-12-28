**SKIP if `BRANCH_TYPE` ≠ `feature`.**

**GATE CHECK (feature only): `GATE_EPIC` must be `ok`.** `ok` covers both "every subfeature done" and "no `epic.md` at all" — a feature with no epic is not an incomplete one.

**IF `GATE_EPIC` is `missing`, `broken`, or `not-probed`:**

```
Incomplete Epic!
${GATE_EPIC_DETAIL}

Pending: ${EPIC_PENDING}

Run /add-build to implement the next subfeature.
```

`GATE_EPIC_DETAIL` is already a full sentence (`Subfeature(s) not done: SF02`) — print it as one, never under a second label. `EPIC_PENDING` is the bare comma-separated id list.

**IF INCOMPLETE:**
- ⛔ DO NOT USE: Write to create changelog.md
- ⛔ DO NOT USE: Bash for done.cjs --merge
- ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
- ✅ DO: Show pending subfeatures and STOP

**IF `GATE_EPIC=ok`:** Proceed normally.
