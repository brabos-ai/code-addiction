# Benchmark

Runs Code Addiction end to end on a small fixture project and records what it cost and whether the
result is right. It is the proof that a change to the prompts did not lose effectiveness: run it on
`main`, run it on the branch, compare.

Internal tooling. Nothing here ships, and CI never runs it, because every run spends provider credit.
CI runs only its pure parts (`scripts/tests/bench.test.cjs`) and `--dry-run`.

## What a run does

1. Builds the release zip from this checkout, in a temp copy, with `scripts/build.js --package` and
   the directory list read from `.github/workflows/release.yml`.
2. Copies the fixture's `project/` into a temp git repo whose `origin` is a local bare repo, and
   installs the zip with the real CLI: `codeadd install --providers <p> --enable-feature agent-mode`.
   `npx codeadd` in that repo runs this checkout's CLI (a shim in `node_modules/.bin`, kept out of git),
   the `codeadd-docs` MCP server in `.mcp.json` is pointed at the same CLI, and Claude Code may use
   either without asking, so the framework's graph search reads the candidate's code.
3. Drives the flow headless, one session per command, as a bot would (`agent-mode/README.md`):
   every question gets `recommended`, and `standard`, `lean` and `hotfix` end at the publish
   question (`/add-done` and `/add-pull-request` never run, nothing reaches GitHub). `full`
   declines publish to take the local merge route, runs `/add-review` and `/add-done` against the
   local bare `origin` with `gh` neutralized (`GH_BIN` -> `no-gh.cjs`, tokens cleared, `Bash(gh:*)`
   excluded), and never pushes to GitHub or opens a PR.
4. Runs the fixture's hidden acceptance tests (the agent never sees them) and the project's own tests.
5. Appends one JSON line to `.bench/results.jsonl` (gitignored).

## Run it

```bash
npm --prefix cli ci                                   # once: the CLI and adm-zip
node scripts/bench/bench.cjs --dry-run                # the plan and the spend ceiling; runs nothing
node scripts/bench/bench.cjs --provider claude --flow standard --runs 3
node scripts/bench/bench.cjs --provider antigrav --model gemini-4-hydrogen-high --flow hotfix
```

The provider CLI must already be logged in: `claude`, or `agy` as
`agent-mode/harnesses/antigravity.md` describes (Gemini models only under a Google subscription).
Permissions are scoped (`acceptEdits` plus `node`, `npm` and `git` on Claude Code, `accept-edits` on
Antigravity); the benchmark never bypasses permissions. Claude Code runs with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`, as
`agent-mode/harnesses/claude-code.md` advises, so no subagent outlives the turn that answers.

**Cost.** `--dry-run` prints the worst case: calls per run times `--max-budget-usd` (Claude Code
only, a cap per call, default US$ 5). Start with `--runs 1`. Antigravity has no per-call cap.

## Flows and fixtures

| Flow | Commands |
|---|---|
| `standard` | `/add-new` → `/add-plan` → `/add-build` |
| `lean` | `/add-new` → `/add-build` |
| `hotfix` | `/add-hotfix` |
| `full` | `/add-new` → `/add-plan` → `/add-build` → `/add-review` → `/add-done` (local merge) |

`fixtures/notes-api/` is a small Node HTTP API with no dependencies. `tasks.json` holds the prompt for
each task and the acceptance files that judge it:

- `tags` (feature, `standard`, `lean` and `full`): tags on notes, normalised, validated and filterable.
- `missing-note` (bug, `hotfix`): an unknown note id answers 200 instead of 404.

A new fixture is a folder with `project/`, `acceptance/` and `tasks.json`. The acceptance tests read
the project from `BENCH_PROJECT_DIR`; keep at least one check that passes on the unchanged project, so
a run that breaks existing behaviour shows.

## When a run stops

A run that ends `stopped` or `failed` prints the command's own reason, any call the provider refused
for lack of permission, and the session to look at. The result line keeps the same `reason`,
`next_step` and `denied` per step. To see what happened call by call (Claude Code only):

```bash
node scripts/bench/transcript.cjs <session-id> --failed       # only the Bash calls that failed
node scripts/bench/transcript.cjs <session-id> --subagents    # every Bash call, subagents too
```

It reads `~/.claude/projects` on the machine that ran the benchmark and prints the commands, whether
each failed, the start of its output and the model's last words.

## Where the turns went

To compare a change with the runs before it (Claude Code only):

```bash
node scripts/bench/measure.cjs                     # the last 3 runs, /add-build
node scripts/bench/measure.cjs --last 6 --stage add-plan
node scripts/bench/measure.cjs --stage add-plan --tokens   # and where the tokens went
node scripts/bench/measure.cjs --stage add-review --tokens # acceptance, cost, turns, files read
node scripts/bench/measure.cjs --stage add-done --tokens   # includes on-demand route parts read
```

`--tokens` adds, per run, the tokens of the main thread and of each subagent (input, cache written,
cache read, output; each message counted once) and every file the main thread read more than once.
For `--stage add-review` and `--stage add-done`, `--tokens` also reports `acceptance`, the full
sorted list of files read by the main thread (tagging `[on-demand]` reference parts), and a
`route parts read` summary line.

For each run it prints the command's cost, the turns the provider reported, the turns that called a
tool and how many of those held a single call, the subagents dispatched, the calls to
`build-ledger.cjs` and `batch-commit.cjs`, and each permission denial; then the most common turn
shapes across the runs. A transcript logs each tool call more than once, so calls count once per
`tool_use` id and a turn is one assistant message.

## What each result line holds

`candidate` (sha, dirty, version), `provider`, `model`, `fixture`, `task`, `flow`, `run`, `outcome`
(`reached-publish`, `done`, `stopped`, `failed`, `too-many-questions`, `no-work-id`, `timeout`, ...),
`totals` (cost in USD, turns, duration, input, cache-read and output tokens; a resumed Claude session
is counted once), `acceptance` and `own_tests` (pass and fail counts), `framework_reads` (Claude Code
only: the framework files the model read with the Read tool, from its transcripts) and `steps` (one
entry per call, with the structured result's status and any permission denials on stderr).

Compare branches on the acceptance pass rate first, then on cost and input tokens. A change that
lowers cost but loses acceptance passes is a regression.
