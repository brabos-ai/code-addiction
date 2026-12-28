Reached from STEP add-done.pr-route's bottom row. Work reached `main` and left no record. Stopping
there would make the index quietly wrong about a delivery that shipped — the same
lie as indexing work that never landed, in the other direction.

This route runs **on `main`**, so `done.cjs` cannot be used at all: its context
mode needs a `[NNNN][L]` in the branch name and its merge mode refuses to run on
`main`.

1. **Resolve the feature from the merge commit's own diff**, matching
   `.codeadd/docs/features/[NNNN][L]-*/`. This is the resolution STEP add-done.resolve-dir already applies to
   `CHANGED_FILES`, pointed at a commit instead of a branch.
2. **Take the delivery facts from the merge commit**, not from a branch diff:

```bash
git diff --name-status <merge-commit>^1 <merge-commit>
```

   The first-parent diff is the whole delivery, whether the PR was merged or
   squashed. ⛔ **Never `git show` on a merge commit:** it has two parents, so
   `git show` prints a combined diff — often smaller than the delivery, sometimes
   empty — and the entry and the changelog would record a wrong file list in
   silence.
3. Write the entry and the changelog, commit them on `main`, and push.

```
IF THE DIFF NAMES MORE THAN ONE .codeadd/docs/features/[NNNN][L]-*/ DIRECTORY:
  ⛔ DO NOT: Pick one and continue
  ⛔ DO NOT: Write an entry for the first match
  ✅ DO: Print every candidate and ask which delivery this is, then STOP
```

   An epic merge touches several subfeature directories at once. Every other
   resolver in this repository stops on ambiguity rather than guessing, and this
   one decides which feature a delivery is filed under.

```
IF THE MERGE COMMIT CANNOT BE RESOLVED:
  ⛔ DO NOT USE: Bash for delivered.cjs write
  ⛔ DO NOT: Reconstruct the diff from plan.md instead of from git
  ✅ DO: Report it and STOP — an entry derived from a plan records intent, not delivery
```

⛔ **Recovery NEVER merges.** It runs `done.cjs --merge` on nothing and calls
`gh pr merge` on nothing: the merge already happened, which is the condition that
put this run here.

**Report in STEP add-done.complete that the run took the recovery route, and why the entry landed
after the merge rather than before it.** An entry whose commit sits after the
delivery it describes is fine; one that hides how it got there is not.
