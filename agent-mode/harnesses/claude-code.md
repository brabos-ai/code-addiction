# Agent mode — Claude Code harness

This guide covers running installed codeadd commands headless with `claude -p`. Shared rules — the
`result.schema.json` contract, the stop rule, main flows, the `codeadd` CLI, the `agent-mode` feature,
answering stops, 3-layer team orchestration, autonomy levels, and optional Notion tracking — live in
`agent-mode/README.md` (`../README.md`).

## 1. Call a command

Pass the schema as **text**, not as a path. `--json-schema` with a path fails with
`--json-schema is not valid JSON`.

bash:

```bash
claude -p "/add-plan add a dark mode toggle" --output-format json \
  --json-schema "$(cat .codeadd/agent-mode/result.schema.json)"
```

PowerShell:

```powershell
$schema = (Get-Content .codeadd/agent-mode/result.schema.json -Raw) -replace '"','\"'
claude -p "/add-plan add a dark mode toggle" --output-format json --json-schema $schema
```

On Windows PowerShell 5.1 the double quotes inside the text must be escaped, as above, or the native
`claude` exe receives a broken argument.

Stdout is one JSON envelope. The result is its `.structured_output` field. Read `status` from it:
`done`, `stopped`, `needs-approval` or `failed`. `needs_approval` repeats the same fact as a boolean.

A run that ends at a STOP, a gate or a refusal is `stopped`, and a run that ends on a question is
`needs-approval`: the schema says neither is ever `done`. To fail a step on anything but `done`, save
the envelope to a file (you still need its `session_id`) and check it. `claude -p` itself exits 0
whenever the model finishes, so the exit code is the caller's to set.

bash:

```bash
claude -p "<command>" --output-format json --json-schema "$(cat .codeadd/agent-mode/result.schema.json)" > out.json
jq -e '.structured_output.status == "done"' out.json > /dev/null
```

PowerShell:

```powershell
$out = Get-Content out.json -Raw | ConvertFrom-Json
if ($out.structured_output.status -ne 'done') { exit 1 }
```

With `--output-format stream-json`, a run that dispatches a subagent can print more than one result
event. The last one is the run's result; an earlier one can be written while the subagent is still
working.

### Permissions a headless run needs

A headless run has no one to approve a prompt, so a step that needs a permission it was not given stops
there. These need one:

- **Write access to the provider skills folder** (`.claude/skills/` in Claude Code). `/add-qa-setup` writes
  the generated `qa-project` skill there.
- **`Bash(node:*)`**: the commands and the migrate prompt run the `node` scripts under `.codeadd/scripts/`.
- **`Bash(python3:*)`**, only for `/add-plan` with the `design` plugin and `ui-ux-pro-max`: the skill's search is a
  Python script. Without it the plan still finishes, with the framework's own design defaults in place of
  that data. `frontend-design` needs no permission of its own.

In Claude Code, grant them with `--allowedTools`, and name a permission mode that lets file edits through
as the alternative:

```bash
claude -p "/add-qa-setup" --output-format json \
  --allowedTools "Edit" "Write" "Bash(node:*)" "Bash(git:*)" \
  --json-schema "$(cat .codeadd/agent-mode/result.schema.json)"
# or, instead of listing tools: --permission-mode acceptEdits
```

Grant only what the command needs. `bypassPermissions` is not the recommended default, and a guide
that sets it by default hands a bot every permission there is.

### Turn off background work

Start every coding session with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` in its environment. In a `-p`
run the end of a turn is the end of the run, and Claude Code can move a subagent or a long shell command
to the background on its own. The run then answers before that work returns, as `stopped` with the
build half done. The variable removes `run_in_background` from the shell and subagent tools and stops the
automatic move, so every validator and reviewer finishes inside the turn:

```bash
CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1 claude -p "/add-build 0007F" --output-format json ...
```

### Orchestrator vs Coding Session permissions

Under 3-layer separation (`../README.md`), orchestrator roles (`codeadd-pm` and `codeadd-tech-lead`) are
read-only on product code, while coding sessions run in dedicated git worktrees with write permissions.

Because skill YAML frontmatter (`name` and `description` only) is portable across providers and frontmatter
tool lists do not block shell writes via unrestricted `Bash`, enforce read-only boundaries at session launch
with Claude Code CLI flags:

- **Hard write-tool denylist (both `codeadd-pm` and `codeadd-tech-lead`):**
  `--disallowedTools "Edit" "Write" "NotebookEdit"`
- **Scoped allowlist for `codeadd-pm`:**
  `--allowedTools "Read" "Glob" "Grep" "WebFetch" "WebSearch" "Bash(node .codeadd/scripts/docs-branch.cjs:*)"`
  (plus Notion MCP tools when tracking cards in Notion).
- **Scoped allowlist for `codeadd-tech-lead`:**
  `--allowedTools "Read" "Glob" "Grep" "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" "Bash(git worktree list:*)" "Bash(git worktree add:*)" "Bash(gh pr view:*)" "Bash(gh pr checks:*)" "Bash(node .codeadd/scripts/build-setup.cjs:*)" "Bash(claude -p:*)" "Bash(agy -p:*)"`
- **Limits of these runtime flags:**
  - `--allowedTools` pre-approves tools and acts as a hard allowlist only in non-interactive `-p` runs (combine with `--disallowedTools "Edit" "Write" "NotebookEdit"` for a hard write ban).
  - Because the Tech Lead dispatches Layer-3 coding sessions via `Bash(claude -p:*)` / `Bash(agy -p:*)`, keeping those child sessions scoped to a dedicated worktree and without `bypassPermissions` / `--dangerously-skip-permissions` is enforced by instructions and runner settings, not by the Tech Lead's own `--disallowedTools` flag.
- **Coding sessions spawned by the Tech Lead** run in their dedicated git worktree with their own
  `--allowedTools` / `--permission-mode acceptEdits` as shown above.

## 2. Resume a stopped run

A run that ends with `status: needs-approval` is waiting for an answer. Take `.session_id` from the
envelope and answer in the same session:

```bash
claude -p "<your answer>" --resume <session_id> --output-format json \
  --json-schema "$(cat .codeadd/agent-mode/result.schema.json)"
```

- `reason` says what the run asks. `next_step` carries the question or the next command.
- Pass `--json-schema` again on every call. The flag belongs to one call, not to the session, so a
  resumed call without it returns no `structured_output`.

Rules for a bot, every time:

- Always resume with `--resume <session_id>`, where `session_id` is the `.session_id` of the envelope the
  run returned.
- Never use `-c` or `--continue`. They pick the most recent session in the directory, which can be
  another bot's.
- Never pick a session by the newest `.jsonl` file. It has the same flaw.
- Always run each agent in its own git worktree. `build-setup.cjs --worktree` carries the installed
  framework into the new worktree; a worktree made by hand needs `.codeadd/` and `.claude/` copied, or
  `npx codeadd install` run in it.
- Never switch branches in a checkout that other agents share.

## 3. Login and authentication

Authenticate Claude Code using the operator's supported login flow (`claude` login or configured
environment) before starting headless runs. Never commit tokens or print credentials in logs.

## 4. Model map (proposal — validate in dogfooding)

Current Claude Code models referenced by the framework:

- **Fable 5.2**: heavy reasoning and long tasks.
- **Opus 5.5**: default Claude Code session model and long coding agents.
- **Sonnet 5.5**: balanced speed and capability.
- **Haiku 5.5**: fast, high-volume tasks.
- **`opusplan`**: Opus for planning, Sonnet for execution.

In the framework today, Claude subagents declare `inherit` (`architecture`, `backend`, `frontend`,
`system-design`), `haiku` (`discovery`, `feature-history`, `git-history`), or `sonnet` (the remaining
15, including `reviewer`, `qa`, `test`, and `plan-reviewer`). `/add-pull-request` requests `haiku`.

| Framework role | Claude Code model (proposal) | Why |
| --- | --- | --- |
| Plan and brainstorm | Opus 5.5 (session; `inherit` on architecture agents) | Highest reasoning for scoping and architecture |
| Very hard or long task | Fable 5.2 | Maximum depth across long multi-step runs |
| Build and dev | Sonnet 5.5 (or Opus session default) | Balanced edits, builds, and tests |
| Review and plan review | Sonnet 5.5 (`reviewer`, `plan-reviewer`) | Careful reasoning over diffs and plans |
| QA and tests | Sonnet 5.5 (`qa`, `test`, `e2e`) | Reliable test authoring and verification |
| Fast, low-cost tasks (discovery, history, PR) | Haiku 5.5 | Fast tier for bounded lookups and summaries |
