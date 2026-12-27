Taken when STEP add-done.local-route's table said **ASK** — no PR exists and either no `Publish:` line
was ever written, or one was written naming a PR that is now gone or closed
unmerged. **These are not the same as a decline, and that distinction is the
whole reason the record exists.**

State which of the three it is, then ask:

```
No PR is open for this branch.
  <no record>          — the build never reached its publish step, so nobody was asked.
  <record, PR missing> — the build recorded <VALUE> but that PR is gone.
  <PR closed unmerged> — <PR_URL> was closed without merging.

Merge locally, or open a PR first?
```

```
IF THE USER HAS NOT ANSWERED:
  ⛔ DO NOT USE: Bash for done.cjs --merge
  ⛔ DO NOT USE: Bash for gh pr merge
  ⛔ DO NOT: Pick the local route because it is the older default
  ✅ DO: Ask, and WAIT
```

| Answer | Go to |
|---|---|
| Merge locally | STEP add-done.local-merge |
| Open a PR first | Say so and STOP — `{{cmd:add-pull-request}}` opens it, then re-run this command, which will route to STEP add-done.pr-merge |
