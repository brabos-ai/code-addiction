# Agent mode — Antigravity harness (`agy -p`)

This guide covers running installed codeadd commands headless with `agy -p`. Shared rules — the
`result.schema.json` contract, the stop rule, main flows, the `codeadd` CLI, the `agent-mode` feature,
answering stops, team roles, and optional Notion tracking — live in `.codeadd/agent-mode/README.md`.

## 1. Google terms compliance (effective 2026-12-01)

Under Google's updated Antigravity terms (2026-12-01), running unmodified `agy` as a tool or subagent
from another harness — including headless `agy -p` — is permitted under AI Pro or AI Ultra
subscriptions, subject to these rules:

- Run only the **unmodified `agy` binary**, via `-p` or ACP.
- **Never extract or use an OAuth token outside the `agy` runner.**
- **One person per account.**
- Authenticate via **AI Pro or AI Ultra plan login** (`agy login`) on the VPS — never `GEMINI_API_KEY`.

## 2. Call a command

`agy -p` accepts a **file path** directly in `--json-schema` (unlike Claude Code, which requires raw
JSON text). Slash/skill expansion is enabled by default in print mode.

```bash
agy -p "/add-plan add a dark mode toggle" --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json \
  --model gemini-4-neon-high
```

Stdout is one JSON envelope. Read `.conversation_id` and `.structured_output` from it. Read `status`
from `.structured_output`: `done`, `stopped`, `needs-approval` or `failed`. `needs_approval` repeats
the same fact as a boolean.

To fail a step on anything other than `done`, save the envelope and stderr to files and check both the
structured output and stderr (section 4):

```bash
agy -p "<command>" --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json \
  --model gemini-4-neon-high > out.json 2> err.log
jq -e '.structured_output.status == "done"' out.json > /dev/null
```

## 3. Resume a stopped run

A run that ends with `status: needs-approval` is waiting for an answer. Take `.conversation_id` from
the envelope and continue in the same conversation:

```bash
agy -p "<your answer>" --conversation <conversation_id> --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json \
  --model gemini-4-neon-high
```

- `reason` says what the run asks. `next_step` carries the question or the next command.
- Pass `--json-schema` again on every call. The flag applies to one call, not the whole conversation.

Rules for a bot, every time:

- Always resume with `--conversation <conversation_id>`, where `<conversation_id>` is the
  `.conversation_id` of the envelope the run returned.
- Never use `-c` or `--continue`. They pick the most recent conversation in the directory, which can
  be another bot's.
- Never guess the latest conversation file or session ID.
- Always run each agent in its own git worktree. `build-setup.cjs --worktree` carries `.codeadd/` and
  `.agents/` into the new worktree; a worktree made by hand needs `.codeadd/` and `.agents/` copied, or
  `npx codeadd install --providers antigrav` run in it.
- Never switch branches in a checkout that other agents share.

## 4. Permissions and headless verification

Pre-authorize the permissions a headless flow needs in `~/.gemini/antigravity-cli/settings.json`
before running the bot. Grant only what the command needs — for example, scoped file edits
(`--mode accept-edits`), write access to `.agents/skills/` (for `/add-qa-setup`), and `node` / `git`
commands under `.codeadd/scripts/`.

`--dangerously-skip-permissions` is **not** the recommended default, and a guide that sets it by
default hands a bot every permission there is.

**Mandatory post-run check (silent-deny guard):** In headless print mode, a denied action does not
halt execution and `agy -p` can still exit with code `0`. Before accepting `.structured_output.status == "done"`,
always verify BOTH:

1. **`stderr` (`err.log`)** for permission denials or tool errors.
2. **Expected artefacts on disk** (for example, the plan file, commits, or test output) exist and
   match the command's contract.

If either check fails, treat the run as failed even when the process exited 0 and the envelope says
`done`.

## 5. Login and workspace setup

Log in on the VPS using your Google AI Pro or AI Ultra subscription (`agy login`). Do **not** use
`GEMINI_API_KEY` or extract OAuth tokens.

Install Antigravity with `agent-mode` enabled in the target project:

```bash
npx codeadd install --providers antigrav --enable-feature agent-mode
# or on an existing project:
npx codeadd modify --providers antigrav --force --enable-feature agent-mode
```

## 6. Gemini-only model lock and model map (proposal — validate in dogfooding)

**Gemini-only lock:** When running `agy` under a Google AI Pro or AI Ultra subscription, use **only
Gemini models**:

- **Gemini 4 Neon** (`gemini-4-neon-{low,medium,high,xhigh}`) — default for new conversations on Pro
  and Ultra, default Orchestrator planner.
- **Gemini 4 Carbon** (`gemini-4-carbon-{low,medium,high}`) — deep-reasoning alternative planner.
- **Gemini 4 Hydrogen** (`gemini-4-hydrogen-{low,medium,high,xhigh}`) — fast default executor,
  available on every plan.
- **Orchestrator** (`gemini-pro-orchestrator-neon`, `gemini-pro-orchestrator`,
  `gemini-pro-orchestrator-argon`) — planner and executor in the same conversation.

Although `agy models` also lists Claude models (`claude-opus-5-5-*`, `claude-sonnet-5-5-*`), **never
select or recommend Claude models under a Google subscription.** Pin an explicit Gemini model with
`--model <gemini-id>` or in `~/.gemini/antigravity-cli/settings.json`.

**Subagents:** Antigravity subagents installed at `.agents/agents/*.md` omit `model:` so they default
to `inherit` (the session's pinned Gemini model) until dogfooding defines `flash` and `pro` semantics.

| Framework role | Antigravity model (proposal) | Why |
| --- | --- | --- |
| Plan and brainstorm | Gemini 4 Neon (High or Extra), or Orchestrator planner | Highest reasoning; default Antigravity planner |
| Very hard or long task | Gemini 4 Neon Extra, or Gemini 4 Carbon | Maximum depth on every step |
| Build and dev | Orchestrator with Gemini 4 Hydrogen executor; Hydrogen alone for simple tasks | Executor handles edits, builds, and tests quickly |
| Review and plan review | Gemini 4 Neon, or Orchestrator planner | Review requires strong reasoning |
| QA and tests | Gemini 4 Hydrogen | Well-defined tests are fast execution work |
| Fast, low-cost tasks (discovery, history, PR) | Gemini 4 Hydrogen | Fast tier for bounded lookups and summaries |

## 7. Out of scope

- ACP (`agy acp`), `/swarm`, Remote Agents, and automatic harness selection by an orchestrator.
- API-key authentication (`GEMINI_API_KEY`), plan switching, and quota metering.
- Mapping Antigravity subagent `model:` frontmatter to `flash` or `pro`.
