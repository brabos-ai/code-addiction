Taken when `PR_STATE=open`. The forge owns the merge, so its rules — required
reviews, required checks, protected branches — are the ones that apply.

```bash
node .codeadd/scripts/done.cjs --commit-push
```

If it exits 1 with `DIRTY_UNRELATED=<path>` lines, nothing was staged: report the list and STOP, as at STEP add-done.collect.

STEP add-done.document's documents land on the branch and CI is re-triggered on the new commit.
**That commit has not been tested yet**, which is the whole reason the next two
items exist.

<!-- slot:agent-mode.ci-watch owner="add-done" fallback="fallbacks/agent-mode.add-done.ci-watch.md" -->
<!-- feature:agent-mode:ci-watch -->
<!-- /feature:agent-mode:ci-watch -->
<!-- /slot:agent-mode.ci-watch -->

Then, **before reading the verdict**, compare the SHA:

```bash
gh pr view --json headRefOid --jq .headRefOid    # must equal:
git rev-parse HEAD
```

⛔ **REFUSE a verdict from any other SHA.** A green check is evidence only for
the commit it ran on. Without this the command reads yesterday's green run and
calls today's untested code gated — the same class of lie as a gate that invokes
a script that does not exist, and harder to see, because the output says pass.

⛔ **Only `success` is a pass.** A `skipped`, `queued`, `neutral` or `cancelled`
required check is the absence of evidence, and this gate treats absence exactly
as it treats failure.

**No required check configured at all → merge, and say so in the report.** A
project with no workflows is not a project with a failing gate, and inventing a
block there would make the PR route unusable.

```bash
gh pr merge --merge
```

⛔ **The method is deliberate.** `--merge` keeps every commit the build made
readable on `main`; a squash flattens them into one line. Never drop the flag:
`gh pr merge` run non-interactively errors without one. A repository that
disallows merge commits refuses here, loudly — report the refusal below rather
than switching method.

Where the repository has auto-merge enabled, `gh pr merge --merge --auto` is the
same guarantee without holding the session open, with the same deliberate flag.

```bash
node .codeadd/scripts/done.cjs --cleanup "$(gh pr view --json mergeCommit --jq .mergeCommit.oid)"
```

From a linked worktree the cleanup prints `WORKTREE_CLEANUP=DEFERRED` and `LOCAL_DELETE=DEFERRED`: the worktree and the local branch stay, and the `HINT=` line carries the commands to run from the primary checkout. Carry that line into STEP add-done.complete.

The sha is passed because the merge creates a NEW commit on the server, and it
is the commit that put the delivery on `main`. Passing it is what lets the
cleanup prove the merge landed without deriving anything from local refs, which
`gh pr merge` does not move.

```
IF THE MERGE IS REFUSED:
  ⛔ DO NOT USE: Bash for done.cjs --cleanup
  ⛔ DO NOT: Retry the merge with a different flag to get past the refusal
  ✅ DO: Report the refusal reason from `gh pr view --json mergeStateStatus,mergeable` and STOP
```

The entry and the changelog then stay on the branch, absent from `main`, which is
the honest state — and STEP add-done.pr-route routes the next run to **Resume**, which skips the
three STEPs that already ran rather than writing their output twice.
