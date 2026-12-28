**SKIP this substep entirely if `BRANCH_TYPE` ≠ `hotfix`.** Feature gates stay on `converge-gates.cjs`. Refactor/chore/docs stay ungated here.

The `Closed out` route already stopped at STEP add-done.detect-branch — this gate never reruns after delivery is indexed and merged.

Run `hotfix-gates.cjs` against the resolved hotfix directory. **Normal and Resume** — validate the current working tree before any close-out write:

```bash
node .codeadd/scripts/hotfix-gates.cjs review-validate "${DIR}"
```

**Recovery** — validate the merge commit tree, not today's `main`:

```bash
node .codeadd/scripts/hotfix-gates.cjs review-validate "${DIR}" --tree "${PR_MERGE_COMMIT}"
```

Use the merge commit SHA the probe already emitted. Never `HEAD` of current `main`.

**GATE CHECK (hotfix only): `HOTFIX_REVIEW` must be `ok`.**

| Verdict | Action |
|---|---|
| `ok` | Proceed |
| `missing`, `malformed` | STOP. Show `DETAIL`. Instruct the user to rerun `/add-hotfix` so its own review becomes current |
| `stale`, `blocked` | STOP. Show `DETAIL`. Instruct the user to rerun `/add-hotfix` on the same branch — it resumes at the short review (STEP add-hotfix.resume-review), not the full hotfix. In the Recovery route (on `main`, branch already merged) there is no branch to resume: report `DETAIL` and STOP |

Never send a hotfix to `/add-review`.

**IF BLOCKED:**
- ⛔ DO NOT USE: Write to create changelog.md
- ⛔ DO NOT USE: Bash for done.cjs --merge
- ⛔ DO NOT USE: Bash for gh pr merge — the PR route is a merge too
- ⛔ DO NOT USE: Write on .codeadd/docs/delivered.jsonl
- ✅ DO: Show `HOTFIX_REVIEW` and `DETAIL`, then STOP
