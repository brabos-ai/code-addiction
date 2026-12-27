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
