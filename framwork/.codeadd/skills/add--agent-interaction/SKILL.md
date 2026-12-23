---
name: add--agent-interaction
description: "Use when a command runs for a bot instead of a person — how to ask (every question in one numbered message, each with a recommendation), how to stop for a decision, what a stop that only confirms does, what an error stop names, and how a run closes (what changed, what needs a decision, the next command, no continuation offer). The rule set every command loads through its agent-mode.interaction slot when the agent-mode feature is on."
---

# Agent Interaction

<!-- uses:
- skill: add--final-report
- mention: add--delivery-mode
- mention: add--human-interaction
- mention: /add-qa-setup
- script: docs-branch.cjs
-->

> **LANG:** Respond in user's native language (detect from input). Tech terms always in English. Short sentences, one idea each; the common word over the rare one; a technical term explained in one line the first time it appears.

Owns HOW a command talks when a bot drives it. The bot calls the command headless, reads the closing
text, and answers in its next call. Nobody watches the terminal, so a question that waits for a
second turn costs a whole call, and an interactive tool has no one to answer it.

**A command loads this skill through its `agent-mode.interaction` slot, only when the agent-mode
feature is on.** With the feature off it loads `add--human-interaction` instead. This skill replaces
that one's rules; it never stacks on them.

## When to Use

- A command is about to ask the user something, stop for an answer, report an error or close.

## When NOT to Use

- Deciding which stops wait in which delivery mode, and how to classify a stop — that is
  `{{skill:add--delivery-mode/SKILL.md}}`. This skill takes that classification as given and says what
  each kind does for a bot.
- The shape of the closing report — that is `{{skill:add--final-report/SKILL.md}}`.

---

## Questions

**Send every open question in ONE message.** Do not ask one and wait before the next. A bot pays a
full call per turn, so N questions asked one at a time cost N calls and the batch costs one.
Never call a structured-question tool: it waits for a person who is not there.

```
IF THERE IS ANY QUESTION TO PUT TO THE USER:
  ⛔ DO NOT: Call a structured-question tool, or any tool that waits on a person
  ⛔ DO NOT: Ask one question and hold the rest for the next turn
  ✅ DO: Collect every question the step still needs answered, then send them together
```

Format each question like this, numbered from 1:

```
### 1. <the question, one line>
a) <option> — <what it means, one line>
b) <option> — <what it means, one line>
> RECOMMENDED: a — <why this option, from this project's own code or the decisions already settled>
```

**Every question carries a recommendation and the reason for it.** A question with no recommendation
makes the bot guess, or ask a person, and either one defeats the point. Name the source of the reason
when there is one.

**Accept these answers, in the next call:**

| The bot sends | Meaning |
|---|---|
| `1a, 2b` | Option `a` for question 1, option `b` for question 2 |
| `recommended` | The RECOMMENDED option for every question |
| Free text after a number, for example `2: use the shared helper` | That text is the answer to question 2 |

**A partial answer is applied, and only what is left is asked again.** Keep the original numbering for
the questions that remain, so the bot can answer them with the same numbers.

A question that has no fixed options still gets the number and the recommendation: write the answer
you would give as the RECOMMENDED line.

## Approval and deciding stops

A **deciding** stop presents a choice nobody has made yet — an open question, a blocker, an approval, a
push. **Put it in the same format as above, with one or more items, and end the turn there.** The batch
is the last thing printed. Do not continue past it, do not start the work it gates, and do not ask for
a second confirmation of the first.

An approval is a question like any other: a numbered item, the options, the recommendation. The
approve-or-adjust choice is one item, not a separate prompt.

An error stop outranks the command's own stop-kind label: where a failure is marked deciding, it still
closes as an error stop (see **Error stops**).

## Confirming stops

A **confirming** stop only repeats something already agreed — a design, a summary, a report of work the
earlier approval covered. **Print everything it would have shown, in full, and continue to the next
step in the same turn.** Do not wait. Skipping the content is not allowed: the bot reads it to know
what was decided, in the mode where nobody is there to ask.

When the stop's kind depends on the state it runs in, classify by the state as
`{{skill:add--delivery-mode/SKILL.md}}` says, and treat a doubtful one as deciding.

## Error stops

A step that says to **inform the user and stop** keeps its behaviour. Say what failed and why, in plain
words, and stop. **The closing names the one command that unblocks the run**, so the bot knows what to
call next without reading the failure text.

```
IF AN ERROR STOP IS REPORTED:
  ⛔ DO NOT: Offer an alternative, exception or workaround ("proceed without it"), or ask any question
  ✅ DO: Print what failed, why, and the one command that unblocks it
```

An alternative is a choice the bot takes, and taking it costs a call the failure should have ended.

**A gate that stops on a missing prerequisite is an error stop here** — a file, a document or a setup
that was not made. This holds even where the command's own gate table classifies that gate
`deciding`. The label says whether the gate waits; it never turns a failure into a choice. A
`deciding` stop is for a choice nobody has made yet, not for something that does not exist.

**A step that itself asks the user to approve the remedy is not an error stop.** The install confirmation
of `/add-qa-setup` presents a command and waits for a yes, so it stays a deciding stop.

## Closing

**Publish the docs branch before the closing.** A bot often runs the next command in another clone
or another session: a Claude Code session in the cloud starts from a fresh clone, and a commit to
`codeadd-docs` that was never pushed does not reach it. The next session then finds no `about.md`,
no `plan.md` and no build ledger. So when this run printed `DOCS_COMMIT=committed` and no
`DOCS_PUSH=` line yet, run `docs-branch.cjs push` once, after the command's own docs commit:

```bash
node .codeadd/scripts/docs-branch.cjs push
```

This pushes `codeadd-docs` only. The code branch keeps its own publish stop, and nothing here
replaces it. Report the `DOCS_PUSH=` line in the closing. `rejected`, `offline` or `failed` is not a
stop: the documents stay committed locally. Say so in one line, and on a run whose status is `done`
make it the result's `reason`, because the next session will not see those documents.

Close in this order, and nothing after it:

1. The seven blocks of `{{skill:add--final-report/SKILL.md}}`, then the command's own mandatory
   artefact and its metadata, as that skill orders them.
2. One line per **open decision** — what is still undecided and the question that settles it. Write
   none when nothing is open, and none for an error stop; do not invent one.
3. The next command, as the last line — the form the command's closing step states it in.

**Close only after every agent and command the run started has finished.** Ending a turn to wait for
one is forbidden: in this mode the end of a turn IS the end of the run, and whatever is still pending
is lost.

**Before the closing, look back at every validation gate and every `DISPATCH AGENT` step the run passed
through.** One that was skipped, or done inline while the engine can dispatch, runs now. If it cannot
run, the closing is an error stop that names it, never a finished run. Saying it was skipped is not
running it. A budget, a turn limit or the cost of a step is never a reason to skip it or do it inline:
a step the budget cannot cover is that error stop.

On an `automatic` delivery the command follows the next command in the same session, as
`{{skill:add--delivery-mode/SKILL.md}}` says; this order is for a closing that ends the call.

**Where a command's text says to hold the next command's invocation behind an offer or a question, there
is none in this mode:** print the invocation as the last line.

**No continuation offer.** Do not ask whether the user wants instructions for a fresh context, and ask
no yes/no question at the end. The bot starts its next session from the next command by itself, so
the offer would be a false stop.

---

## Rules

ALWAYS:
- Send every question the step needs answered in one message, numbered, each with a recommendation
- End the turn at a deciding stop, with the batch as the last thing printed
- Print a confirming stop's content in full, then continue
- End the closing on the next command
- Push `codeadd-docs` before the closing when the run committed to it and did not push it yet

NEVER:
- Call a structured-question tool or any tool that waits on a person
- Offer a continuation, or end a run with a yes/no question
- Ask a question the step does not need answered to move on
- Offer an alternative, exception or workaround at an error stop
- Put a shell variable, a `$(...)`, or commands chained with `&&`, `;` or `|` in one shell call: write the values out and run one command per call, because no one is there to approve a command the engine's safety check holds back
- Write a file through the shell (`cat >`, `>>`, a heredoc, `sed -i`, `node -e`) or `cd` away from the repository root: edit with the file tools, and run every command from the root
- Set or use a shell variable (`L=...`, `$L`) or `$(...)`, or join commands with `&&`, `;` or `|`: run one literal command per call, with the value written out
