Reached from STEP add-done.pr-route's second row. **Every gate below still applies in full** — a
delivery is not exempt from grading because someone tried to merge it once. What
changes is that four STEPs already ran and must not run again:

| STEP | Normal | Resume |
|---|---|---|
| 4 | The gates | **Unchanged.** They all still run |
| 5 | Validate and promote QA evidence | **Skipped.** The promotion already ran |
| STEP add-done.complement-changelog | Generate the changelog | **Skipped.** Committed by STEP add-done.document's commit |
| STEP add-done.wiki | Update the wiki | **Skipped.** Same commit |
| STEP add-done.rebuild-docs-knowledge | Rebuild the docs index | **Runs.** The index is a gitignored cache of the user's own markdown, not something a commit carries — a skipped rebuild leaves it describing the tree before this delivery |
| STEP add-done.write-delivery-index | Write the index entry | **Skipped.** The entry is on the branch |
| 8 | Merge | The only work left |

⛔ **STEP add-done.promote-qa is skipped rather than re-run, and that is not caution.** Promotion is
idempotent, so a second run is safe — and therefore indistinguishable from a
first. A reported skip is evidence that the step already happened; a silent safe
re-run is not.

**What is left to find out is why the merge was refused.** The branch state is
correct and nothing here repairs it. Report the reason from
`gh pr view --json mergeStateStatus,mergeable` in STEP add-done.complete, alongside which STEPs
this run skipped.
