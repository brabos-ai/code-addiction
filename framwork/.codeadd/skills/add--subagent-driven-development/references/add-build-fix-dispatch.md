# /add-build chapter: Correction Dispatch (`@fix-agent`)

Read when a wave has routed rows, before its first `@fix-agent` dispatch. It covers the dispatch, the round cap, the re-review rule and the breaker. Then return to the /add-build step that routed the rows.

**DISPATCH AGENT: `@fix-agent`** [full-access, standard] (first prompt line: run Domain Skills Bootstrap first) — **ONE dispatch for the whole wave**, never one per area; start prompt with `Run Domain Skills Bootstrap first: node .codeadd/scripts/feature-skills.cjs --inline "<feature docs dir>"` (fill dir + `SFxx` on epic), never waive for any area.
- **Inputs:** `AREAS` (every area the wave's rows touch), the wave's `ROUTED_ROWS` **in the table's own order**, `ATTEMPT`, `MAX_ATTEMPTS = 3`, `BUILD_ERRORS` verbatim.
- **`ATTEMPT` is supplied by this command, never by the agent, and it counts WAVES.** A leaf agent cannot see its own history, so the cap lives here where the loop can see it.

```
IF THE WAVE'S ROUTED ROWS SPAN MORE THAN ONE AREA:
  ⛔ DO NOT: Slice ROUTED_ROWS by area and dispatch one agent per slice
  ⛔ DO NOT: Give each slice its own ATTEMPT counter
  ✅ DO: Pass every row, in the table's order, to ONE dispatch with one ATTEMPT
```

⛔ **Slicing the table by area discards the two things it encodes.** It is sorted by severity first
and area second, and it carries `Blocked by` — so a per-area agent works a minor row before another
area's blocker, and cannot resolve a `Blocked by` that points outside its own slice at all.

**`MAX_ATTEMPTS` is 3, and the model escalates at round 3 — not at round 2:**

| Round | Model passed to `@fix-agent` |
|---|---|
| 1 | the agent's declared model — pass no `MODEL` |
| 2 | the agent's declared model — pass no `MODEL` |
| 3 | an explicit `MODEL`, **one tier above** the agent's declared model |

Two rounds on the declared model is a fair trial. A loop that survives two rounds usually means the agent
cannot see its own problem, and a third round on the same model buys nothing.

**Every fix round that carries a reviewer-sourced row is re-reviewed** — record `FIX_BASE` before the dispatch and run
the scoped re-review in STEP add-build.re-review after it returns. Append **one ledger line per round**, not one per area, naming the areas
the wave spanned:
`T02: fix round 1/3 (backend, frontend — 2 addressed, 0 open, 1 deferred; commits d4e5f6a..b7c8d9e)`.

**A build-only round gets no re-review.** A round is build-only when EVERY row in its `ROUTED_ROWS` came from a
build error, from a test-agent `BLOCKED` entry (STEP add-build.merge-ticks), or from a failing `@e2e-agent` spec
assertion (`qa-pipeline`) — there is no reviewer judgement in it that a fix could misread. Its gate is the build
green and the project's test command green (the build alone when the project has no test runner) — and, when the
round carries e2e rows, the spec re-run green, run by you as a command and never by a second `@e2e-agent`. The
Final Review reads that fix diff later, inside the unit's whole range. Its ledger line says so:
`T02: fix round 1/3 (build-only — build green, tests green; commits d4e5f6a..b7c8d9e)`.
⛔ One reviewer-sourced row — the area validator, the Final Review, `/add-review`'s `## Fix Routing` or the
Compliance Gate's missing-requirement rows — puts the whole round back under re-review.

⛔ IF `ATTEMPT` would exceed `MAX_ATTEMPTS`, stop dispatching — then split on what is still open:

- **Open review findings → THE BREAKER: rule and continue. Do NOT stop the session.** Adjudicate each open
  finding yourself and write one `Ruling:` line per finding to the ledger in the STEP add-build.ruling-format format. Then move
  to the next task. A session parked on a question costs a day; a wrong ruling costs rework the human can
  see and undo, and STEP add-build.complete puts every ruling in front of them.
- **A red build → the BUILD GATE stands.** A failing build is not a finding to adjudicate. Report the
  unresolved rows and the last `BUILD_ERRORS`, append the failure to the ledger, and STOP. ⛔ DO NOT
  continue to the next STEP as if the build passed, and ⛔ DO NOT rule a compile error away.

Rows the agent returns as `NOT_MINE` (`data-seed`, `env-boot`,
capability-invalid, `@ux-agent` design-spec) are surfaced to the user as
decisions — never silently re-dispatched.
