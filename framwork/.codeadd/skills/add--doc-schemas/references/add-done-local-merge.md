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
