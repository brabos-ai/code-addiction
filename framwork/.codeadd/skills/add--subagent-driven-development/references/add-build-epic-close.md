# /add-build chapter: closing an epic subfeature

Read on an epic only: the DELTA pass from `## Final Review` on the last subfeature, `## The Checkpoint Sequence` from `## Loop End`, and the epic-wide gate after the last checkpoint. Then return to `## Loop End`.

### DELTA pass — the epic's last subfeature only

**Run from `## Final Review`, on the epic's last subfeature, before its review dispatch.** Dispatch the
cross-subfeature judge once more.

**DISPATCH AGENT: @consistency-agent** (first prompt line: run Domain Skills Bootstrap first) — start prompt with `Run Domain Skills Bootstrap first: node .codeadd/scripts/feature-skills.cjs --inline "<feature docs dir>"` (fill dir + `SFxx` on epic), never waive
- **Capability:** read-only
- **Input:** `mode: DELTA`, the full resolved subfeature roster from `epic.md`, `HAS_DESIGN`, every
  subfeature's `plan.md` / `about.md` / `design.md` (paths), the last `FULL`-pass verdict recorded for each
  subfeature, and which of those documents changed since that verdict (from `git log` on their paths)

**WAIT** for the report. It re-checks only the dimensions whose inputs changed since their last verdict,
and says which it skipped and why. Its findings join `## Final Review`'s list, routed by
`{{skill:add--cross-sf-consistency/SKILL.md}}`'s Routing Hints — same judgement, same fix wave.
`informational` findings are reported, never blocking.

⛔ **The ordering is the mechanism.** A judgement that runs after the thing it judges was committed and
tagged cannot gate anything. Running it inside the final review lets an open `blocker` reach the
`Final review: blocked N` line, which the Checkpoint Sequence refuses to pass.

### Epic-wide gate — after the last checkpoint

After the last subfeature's checkpoint has landed, run the gate script once with NO `SFxx` argument:

```bash
node .codeadd/scripts/converge-gates.cjs ".codeadd/docs/features/${FEATURE_ID}"
```

Require `GATE_EPIC=ok` — every row reads `done`, because each checkpoint flipped exactly one.

```
IF GATE_EPIC IS NOT ok:
  ⛔ DO NOT: Report the epic as complete
  ⛔ DO NOT: Flip the missing row now to make the gate pass
  ✅ DO: Go to STEP add-build.publish, and print EPIC_PENDING before the question
```

---

## The Checkpoint Sequence

**One definition, run only from `## Loop End`, on an epic.** A simple feature has no subfeature tag to
name — `/add-done` owns that feature's commit. `EPIC_CURRENT_SF` below is the `SFxx` Loop End resolved.

**Convergence first.** Run the scoped gate script and read its `KEY=VALUE` lines — never re-derive a gate
by reading the documents yourself:

```bash
node .codeadd/scripts/converge-gates.cjs ".codeadd/docs/features/${FEATURE_ID}" "${EPIC_CURRENT_SF}"
```

`GATES_OK=5/5` → the subfeature **converged**, continue with step 0. Anything short of `5/5` → exit
BLOCKED naming each gate that is not `ok`: no row flip, no commit, no tag. STEP add-build.publish prints them.

0. **Pre-check — no unresolved `blocker` stands.** Read whichever verdict `REVIEW_SOURCE` names. `review` →
   scan the highest `review-NNN.md`'s `## Fix Routing` for a `blocker` row not marked resolved.
   `build` → the ledger's last `Final review:` line; `blocked N` is an unresolved blocker, and its
   `Blocker suggestion:` lines are printed with the exit.

   ```
   IF AN UNRESOLVED blocker STANDS:
     ⛔ DO NOT USE: Bash for git add, git commit or git tag
     ⛔ DO NOT: Edit epic.md to flip the row
     ✅ DO: Exit BLOCKED naming the subfeature, every blocker, and each suggestion
   ```

   This is what gives a `blocker` severity teeth. Without it the severity is a word no step reads.

1. **Flip the row AND write the `checkpoint` cell — ONE edit.** In `epic.md`'s
   Subfeatures table, set this subfeature's `status` cell to `done` and its
   `checkpoint` cell to `${FEATURE_ID}-${EPIC_CURRENT_SF}-done` — step 4's tag
   name minus its `checkpoint/` prefix, the exact shape the `epic` schema
   specifies (`{{skill:add--doc-schemas/references/schemas/epic.md}}`). Resolve
   both columns **by header name**; add a `checkpoint` column to the header when
   the document carries none yet. This sequence is that cell's only writer.

2. **Save the docs change, then verify it.** The row flip in `epic.md` and the
   checkpoint's other docs (`review-NNN.md`, ledger files) are NOT staged in the
   code commit — they live on `codeadd-docs`. Right before the code commit, run
   `node .codeadd/scripts/docs-branch.cjs commit "<checkpoint message>"` and read
   its `DOCS_COMMIT=` line: `committed` or `clean` goes on; `failed` stops the
   checkpoint — exit BLOCKED and do NOT commit, or the epic silently never
   progresses. The code commit then stages code only (`git add -A`) — every task
   was already committed, so it carries nothing to stage: commit it with
   `git commit --allow-empty`, because this commit exists to carry the gate lines
   and the tag, not a diff.

3. **Commit — gated on convergence.** A subfeature that did not converge
   produces NO row flip, NO checkpoint commit and NO tag — and **the absence of
   the checkpoint TAG is the signal, never the absence of a commit.**
   ⛔ **Do not read commits as evidence of convergence.** This command commits
   once per task, so a subfeature that failed every gate still leaves a branch
   full of commits. The tag is the only artefact that exists solely on the
   converged path. `status.cjs` derives `LAST_CHECKPOINT` from
   `git tag -l "checkpoint/${FEATURE_ID}-*-done"` — read that.
   Follow `add--commit`'s type and message conventions for the body.
   **Gate lines:** the commit carries **the six gate lines** — `GATE_REVIEW`,
   `GATE_QA_BASELINE`, `GATE_EPIC`, `GATE_COVERAGE`, `GATE_LEDGER`, `GATES_OK` —
   **copied verbatim from `converge-gates.cjs`'s output** above, as **body
   lines** beneath the Conventional Commits body, NOT as git trailers:
   `GATE_REVIEW=ok` carries no `Key: value` colon, so `git interpret-trailers`
   never sees it as a trailer, and calling it one invites someone to "fix" it
   into a shape `git log --grep=GATES_OK` no longer finds. Copy those six, and
   only those six.
   ⛔ DO NOT reformat, summarise, re-word or author these lines. They are
   copied, not written — `git log --grep=GATES_OK` reconstructs which
   subfeatures converged and on what evidence.

4. **Tag — ANNOTATED, not lightweight.**
   `git tag -a "checkpoint/${FEATURE_ID}-${EPIC_CURRENT_SF}-done" -m "<subfeature> converged"`,
   ON the commit just made.

   ⛔ **A lightweight tag (`git tag <name>`, no `-a`) is NOT acceptable.**
   `git push --follow-tags` pushes annotated tags only — it silently skips
   lightweight ones, so a lightweight checkpoint never reaches the remote when
   STEP add-build.publish publishes.

5. **Do NOT push here.** The push is STEP add-build.publish's, and on a branch with no PR it
   is the publish question — the one stop every delivery ends on. A checkpoint
   pushed mid-delivery would publish work before the user answered it. The
   local tag is enough for a resume on this machine; STEP add-build.publish pushes it with the
   branch.

   ```
   IF A CHECKPOINT TAG HAS JUST BEEN CREATED:
     ⛔ DO NOT USE: Bash for git push
     ✅ DO: Return to ## Loop End — STEP add-build.publish publishes branch and tags together
   ```
