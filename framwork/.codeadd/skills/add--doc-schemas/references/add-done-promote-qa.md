For a feature branch, `QA_BASELINE` from STEP add-done.validate is the only promotion manifest. Run in this exact order:

1. Execute `node .codeadd/scripts/qa-evidence.cjs validate "${DIR}" "${QA_BASELINE}"`.
2. Require exact per-scope equality between the review baseline and the current highest working runs. A newer run, missing scope, malformed ID, incomplete source, report-number mismatch, or schema-invalid report blocks finalization.
3. Execute `node .codeadd/scripts/qa-evidence.cjs promote "${DIR}" "${QA_BASELINE}"` only after validation succeeds.
4. Parse every `ACTION`, `SCOPE`, `FINAL`, and `FINAL_REPORT` line for STEP add-done.document and STEP add-done.preview.
5. Set `QA_PROMOTION_STATUS=passed`. `BASELINE=none` with no working runs is a valid no-op.

Promotion copies each complete working run to `_tests/final/run-NNN/` through a temporary sibling and rename. Existing byte-identical snapshots are no-ops; different content at the same final run ID is an immutable conflict. Findings and severity are preserved verbatim — `final` means reviewed delivery evidence, not clean QA.

**IF either script call fails:**
- ⛔ DO NOT USE: Write to create `changelog.md`
- ⛔ DO NOT USE: Bash for `done.cjs --merge`
- ✅ DO: Surface the exact script error. For baseline drift, require `/add-review`; for incomplete/conflicting evidence, require correction before retrying `/add-done`

Do NOT stage, commit, push, move, or delete evidence here. **`done.cjs` owns every LOCAL git write on both routes** — the PR route calls its `--commit-push` and `--cleanup` modes — and promotion remains retry-safe.
