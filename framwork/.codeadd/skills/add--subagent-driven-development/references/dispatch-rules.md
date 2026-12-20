# Dispatch Rules — Starting a Subagent

Reference for `add--subagent-driven-development`. Every dispatching command points here.

---

## Foreground Only — No Turn Ends With Work Pending

A subagent or long command in background/async mode closes the run early if the turn ends to wait. Some
engines run a subagent in the background even when foreground is requested.

```
IF DISPATCHING A SUBAGENT OR LONG SHELL COMMAND (GATE, BUILD, TEST):
  ⛔ DO NOT: Choose background/async mode, or dispatch parallel agents one per message
  ✅ DO: Run in the foreground — parallel agents go out as several calls in one message; set a covering timeout

IF A DISPATCH LAUNCHES IN BACKGROUND / ASYNC, OR WORK IS PENDING:
  ⛔ DO NOT: End the turn to wait, or write the closing or the result meanwhile
  ✅ DO: Keep working inside the same turn until its result arrives, waiting with the engine's own blocking
         wait or output read for that agent or command (or polling its output file), then continue

IF A BACKGROUND RESULT ARRIVES AFTER THE TURN WAS INTERRUPTED OR A RESULT WAS ALREADY EMITTED:
  ⛔ DO NOT: Stop or re-emit "stopped" — it is not the end of the run
  ✅ DO: Continue the remaining steps of the command from where the ledger says; report "stopped" only for a real hard stop
```

**Never end the turn while an agent or command is pending.**

**Carve-out: an app server a step boots on purpose** (`qa-project` Managed App Lifecycle) is owned and torn down by the step, not pending work.

---

## A Fresh Dispatch Leaves Resume Fields Empty

Subagent tools often carry an optional field to **continue an earlier subagent** (resume, session or task id). The engine accepts only an id it issued itself.

```
FIRST DISPATCH IN THIS STEP:
  ⛔ DO NOT: Fill any resume, session or task-continuation field, or invent an id (UUID, task label, feature id, counter)
  ✅ DO: Leave the field out; let the engine create the session

CONTINUING AN EARLIER SUBAGENT:
  ✅ DO: Pass only the id an earlier dispatch in this same session returned, verbatim
  ⛔ DO NOT: Pass an id from a prior session, document or ledger
```

**An invented id fails the dispatch and retries every task.** Task (`T01`), feature and batch ids identify disk work, not session ids.
