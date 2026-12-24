# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project follows Semantic Versioning.

## [Unreleased]

### Added
- `scripts/bench/measure.cjs --tokens`: per run, the tokens of the main thread and of each subagent, and the files read more than once, to find where a command's cost goes.
- **Context budget for the framework itself:** `scripts/context-budget.cjs` measures, for every product command, the instruction text it loads before its first step and everything it names, and CI checks it against `scripts/context-budget.json`. Today `/add-build` loads about 177 KB at start. The limits only go down: a change that slims a command locks the gain with `--lower`, and growth needs a visible edit to the file.
- **Benchmark measurement (internal):** `scripts/bench/measure.cjs` prints, for the last runs, where a command's turns went: turns with a tool call and how many held a single call, subagents, calls to `build-ledger.cjs` and `batch-commit.cjs`, permission denials and the most common turn shapes, counting each tool call once.
- **End-to-end benchmark (internal):** `scripts/bench/` builds the release from the checkout, installs it in a fixture project, drives `/add-new`, `/add-plan` and `/add-build` (or `/add-hotfix`) headless on Claude Code or Antigravity, and runs hidden acceptance tests. It records cost, turns, tokens and the framework files read, so a prompt change can be compared with `main` before it merges. It spends credit and never runs in CI.
- **Plan gates as scripts:** `interface-check.cjs` compares every `Consumes` in `tasks.md` with the `Produces` of the earlier task it names, character for character, and `/add-plan` runs it instead of comparing by eye. `doc-gate.cjs` runs the mechanical part of the doc validation gate (frontmatter, `type:`, `schema:`, the feature `branch:`, every `## Relations` line and its target) for every command that writes a schema-gated doc. A single-area `/add-plan` writes that area's plan itself; the test spec, the task breakdown, the plan review and the readback still run.

### Changed
- `/add-build` with `tdd-pipeline`: the `@test-agent` dispatch now asks for every exported function of the area, each success, error and edge path the contract tests do not assert, with no size limit and no closed list of cases. The benchmark showed its test count followed whatever limit the main thread wrote into the prompt (6 to 20).
- New `close-check.cjs`: the `/add-build` compliance gate runs it instead of scanning the ledger by hand. It compares `tasks.md` with `build-ledger.md` and lists everything still missing at once (a task's `complete` line or tick, an area's `validated` or `tests` line, a fix round's re-review), each with what to do. The `/add-plan` TDD rules say an unchanged behaviour is a case only with a real test.
- `review-package.cjs` refuses to package a TDD plan (T-TEST lines in the `tasks.md` beside its output dir) until `build-ledger.md` has a `<area>: tests (` line, so the validator is stopped before it runs instead of refused after. The T-TEST commit step and its `batch-commit` refusal show the `--expect-red "<test runner> <test file>"` shape.
- `batch-commit.cjs` takes one test per spec case: a test line naming two case IDs is refused, and an ID only counts in a test's name; a hand-written `N added` is replaced by the real count instead of refused. In a TDD plan `interface-check.cjs` refuses a `Service: test` task in `## Execution` and an Execution task that writes a `T-TEST` file.
- Spec cases are numbered `C01`, `C02`… (never `T01`, a plan task), each becomes one test named with its ID, and a `T-TEST-NN` line lists the cases it covers. `interface-check.cjs` refuses a TDD plan whose `T-TEST` line names no case or that leaves a spec case uncovered; `batch-commit.cjs --tasks` refuses a `T-TEST` commit whose test file has no test named for one of its cases. `/add-new` forbids reading or searching with `cd` or `../`.
- `/add-build`'s ledger table and TDD steps show the lines exactly as `batch-commit.cjs` takes them (`BUILD_STATUS={STATUS}`, `{ADDED} added`), so the first call is accepted; `batch-commit.cjs` refuses `--no-change` for a `T-TEST-NN` task; `/add-plan` reads documents with the Read tool from the repository root, never with `cd`, `../` or chained `cat`.
- An area's `tests` line counts its own cases: `batch-commit.cjs` fills `{ADDED}` from the test cases added in the staged test files, refuses a number written by hand, and stops when there are none. `/add-build` says the plan's `T-TEST-NN` tasks are not `@test-agent`'s batch, and `add--agent-interaction` forbids shell variables, `$(...)`, chained commands and `node -e` writes.
- In a TDD build, `build-ledger.cjs` refuses a `validated` line whose range has no `review-package-<base>-<head>.md` in `_build`, and turns `..HEAD` in that line into the commit's hash. `/add-build` no longer says to dispatch the validator "immediately" after the last task: with `tdd-pipeline` it comes after the area's `@test-agent` batch, and a test agent that adds no test is a hard stop.
- An area's `tests` line must come from a batch that commits at least one test file (`batch-commit.cjs` refuses it with `--no-change` or without a test path), and in a TDD build `build-ledger.cjs` refuses a `validated` line whose range does not hold that tests commit, so the validator judges the tests too.
- `build-ledger.cjs` refuses an `<area>: tests (…)` line unless its commit range carries `Task-Id: <area>` (only batch-commit writes it), and, in a TDD build, refuses `<area>: validated (…)` before that area's `tests` line, so `@test-agent` runs before the validator.
- `/add-build` TASKS MODE runs `@test-agent` as a numbered step after an area's last task (with `tdd-pipeline`), records `<area>: tests (…)` in the ledger and refuses completion without it; it reads the feature documents with the Read tool right after `status.cjs` and writes `tasks.md` ticks with Edit only. `/add-plan` reads `add--test-specification` whole before writing the test spec itself.
- `/add-build` loads `add--subagent-driven-development` only in SUBAGENTS mode (its start context falls from 163.6 KB to 129.2 KB); it records `BASE`/`FIX_BASE` from a plain `git rev-parse HEAD` and passes `HEAD` to `review-package.cjs` instead of `$(...)`, which a headless run denies; it reads the feature documents with the Read tool, never `cd`; and in DIRECT mode it still dispatches `@test-agent` after its own work on an area. With one specialist, `/add-plan` loads `add--test-specification` before writing the test spec.
- `interface-check.cjs` checks TDD order when the plan carries a test spec (a `Test Spec…` or `Contract Tests…` heading in `plan.md`, or `T-TEST-NN` tasks in `tasks.md`): a `## TDD` section with `T-TEST-NN` tasks before `## Execution`, and no `Service: test` task after a code task (`TDD_ORDER=pass|fail|skip`; a fail exits 1). `/add-plan` re-runs it after any edit to `tasks.md` past the readback.
- `/add-plan`: a `fix-then-ok` verdict with no blocker is fixed, re-gated and delivered without a second review (`@readback-agent` reads the result next); the architect is sent to `add--tasks-checklist` by name, so the main thread no longer opens it. Referenced context falls from 213.6 KB to 192.2 KB.
- `/add-plan` spells out `fix-then-ok` inline (apply the fixes, re-gate, one re-review) and loads `add--review-discipline` only for a blocker; its tasks rules no longer send the main thread into `add--tasks-checklist`; documents are written only with Write and Edit.
- `/add-plan` starts lighter: it no longer loads `add--plan-review` (the reviewer agent carries it) or `add--tasks-checklist` (the architect loads it from a short prompt), loads `add--review-discipline` only when the verdict is not `ok`, and with one specialist writes the TDD test spec itself instead of dispatching a subagent. Its start context falls from 102.7 KB to 95.6 KB.
- `batch-commit.cjs` never takes `--no-change` as another flag's value, and prints its refusal reason last, as `REFUSED: <reason>`, after the usage.
- `batch-commit.cjs --no-change` closes a task that changes no file (validation only) with an empty commit carrying its trailers, so its `complete` line passes the ledger check without an invented edit. `--help` says each command runs in a shell and a pattern with `( )` must be quoted.
- `batch-commit.cjs` refuses a task's `complete` line without `BUILD_STATUS={STATUS}` or with a status word written beside it (`red`, `passing`), and refuses a flag with no value instead of taking the next flag as its value. `/add-build` passes the project's test command as `--partial` when a task's `Verify` runs only its own layer, so a red suite records `partial`.
- `build-ledger.cjs` refuses a `Publish: declined|pr-opened|no-gh` answer unless an earlier call wrote `Publish asked: <offer>`, and refuses both in one call. `/add-build` records the question before asking and states that the ledger is append-only: never written or edited by hand.
- `batch-commit.cjs` refuses a `--line` that writes its own `BUILD_STATUS=`: only `{STATUS}`, which the script fills in, is accepted. A TDD contract test (`T-TEST-NN`) is now one task per commit, and with `--tasks` its test file must run as `--expect-red`; `build-ledger.cjs` checks a `T-TEST-NN: complete` line against its commits too.
- **Only `batch-commit.cjs` closes a task:** `build-ledger.cjs` appends a `T0N: complete (commits BASE..HEAD, …)` line only when that range holds commits that all carry `Task-Id: T0N`, so a task cannot be marked done by hand on top of another task's commit (a benchmark run did this after `batch-commit.cjs` refused two tasks in one commit). `batch-commit.cjs` answers `--help` with its usage, and a task's `--line` needs `--task-id`.
- **A failing test can no longer be committed as passing (found by the benchmark):** `batch-commit.cjs` takes one or more `--verify` commands (the build, and the task's `Verify` in TASKS MODE), runs them before staging, and stops with `VERIFY_FAILED=` and nothing staged when one fails. In one benchmark run a task was committed with four failing tests and `BUILD_STATUS=pass`, because the test run and the commit were two chained commands. A syntax check such as `node --check` is refused as a verify. A TDD test task, whose tests are written before their code, commits with `--expect-red`: its tests must fail, a test that already passes stops the commit, and `{STATUS}` writes `red` in the ledger line instead of `pass`. `--task-id` takes one task, so one commit holds one task, and the script works from the project root wherever the shell is, including inside `.codeadd/docs`. With `--tasks`, the task's own `Verify` from `tasks.md` must be one of the commands, so a filter of older tests no longer passes; when the task's tests still need a later task, `--partial` commits and records `partial`, and it needs no passing command beside it. A command that only loads a module (`node -e "require(...)"`) is refused as a verify too. The outcome (`STATUS=`, `RESULT=`, or `VERIFY_FAILED=` and `EXIT=`) is always the last thing printed, so `| tail` cannot hide it.
- **`/add-build` asks before any `gh` call:** whether a PR exists comes from the ledger's `Publish:` line, and `gh` runs only after a yes to publishing, because a headless engine denies it.
- **Fewer denied commands in headless builds (found by the benchmark):** agent mode never writes a file through the shell (`cat >`, `>>`, a heredoc, `sed -i`) or leaves the repository root, and the implementation subagent's template and the definitions of the agents `/add-build` dispatches (backend, database, frontend, fix, test, e2e, reviewer, consistency, ux) say the same, also against shell variables, `{a,b}` and chained commands; `/add-build` itself writes tests with the Write and Edit tools; `/add-build` runs `build-setup.cjs` without an `echo $?` after it. Those two commands were denied in every run of the last two benchmarks, and one ledger call failed after a `cd`.
- **One call closes a build batch:** `batch-commit.cjs` records the base commit, stages the batch's files by path (an absent one is skipped, nothing staged is an error, never an empty commit), commits with the `Task-Id` and `Feature-Id` trailers, records `HEAD` and appends the batch's ledger lines with `{BASE}..{HEAD}` filled in. `/add-build`'s commit step and the e2e batch use it. In agent mode a shell call holds one literal command, so that step was four or five calls in sequence; the benchmark's turn breakdown found most of a build's single-call turns there.
- **One ledger call per step:** `build-ledger.cjs <LEDGER_FILE> --lines <LINE>...` appends every line a step produced in one call, checking each as before (the `Final review:` grammar and number included); one bad line writes none, and the identity header is derived from the ledger's directory. `/add-build`, `add--subagent-driven-development` and `add--review-discipline` now write a task's `complete` line with its deferred minors, a fix round with its deferred minors, the pre-flight rows, and the rulings with the final verdict and its head line, each in one call. The benchmark showed 11 to 17 single-line calls per build, one turn each. The single-line form is unchanged. `/add-build`'s context budget rises by about 240 bytes and `/add-plan`'s and `/add-new`'s by 21.
- **`add--doc-schemas` keeps only what a doc writer needs:** the schema version history, the format-reference table, the known gap in fresh-reader review, self-governance, cross-references and the migration note move to `references/maintaining.md`, read when the skill itself changes. The validation gate's frontmatter and `## Relations` checks now say what `doc-gate.cjs` already checked. The skill goes from 32 KB to 27 KB, and every command that loads it at start reads 5 KB less.
- **One file per doc schema:** `add--doc-schemas/references/new-feature.md` keeps the shared notation and a table of its six schemas, each now in `references/schemas/<schema>.md`. A command reads the notation and the one schema it writes or checks, about 10 KB instead of 29 KB; every pointer to a single schema (the `feature-design` Location rule, the `epic` table, the design consolidation contract) names that schema's file. The schema text is unchanged.
- **`/add-build` reads its mode-specific parts on demand:** DEVELOPMENT MODE, CORRECTION MODE, the `@fix-agent` Correction Dispatch and the epic close (DELTA pass, Checkpoint Sequence, epic-wide gate) moved into chapters under `add--subagent-driven-development/references/add-build-*.md`. The step that decides points at the chapter, so a run reads only the route it takes; the command is 15% smaller, and the text is unchanged.
- **`/add-done` and `/add-pull-request` run only when the user names them on Claude Code:** their built Claude commands carry `disable-model-invocation: true`, so Claude Code no longer invokes them on the model's own initiative. Typing the command, or a headless prompt that names it, works as before. Other providers are unchanged. Declared with `userOnly` on the command and `userOnlyCommands` on the provider in `framwork/provider-map.json`.
- The agent-mode hub, the Claude Duet guide and `codeadd-pm` now say the docs push happens at the close, and keep the manual `docs-branch.cjs push` only for a run whose `DOCS_PUSH=` line is not `pushed`.

### Fixed
- **Headless builds follow their own review rules (found by the benchmark):** a single-area `/add-build` (DIRECT) still dispatches the area validator before the commit; in agent mode a command never reports `done` over a skipped gate and runs one literal shell command per call, so an engine's safety check has nothing to hold for approval; a background agent is waited for inside the turn with the engine's own blocking wait. `build-ledger.cjs` now adds the `(after review-NNN)` suffix to a bare `Final review:` verdict and refuses a number other than the feature's highest `review-NNN.md`, so a build can no longer cite a review that does not exist.
- **A budget is no reason to skip a step (found by the benchmark):** in agent mode a budget, a turn limit or the cost of a step never justifies skipping it or doing it inline; a step the budget cannot cover ends the run with an error that names it. `doc-gate.cjs` accepts the single word `None` under `## Relations`, as the schemas write it, and fails an empty section.
- **Agent mode publishes the docs branch at every close:** with the `agent-mode` feature on, a run that committed to `codeadd-docs` and did not push it runs `docs-branch.cjs push` before its closing and reports the `DOCS_PUSH=` line (`add--agent-interaction`, Closing). Before, only `/add-done` pushed, so a fresh clone (a Claude Code session in the cloud, as in the Claude Duet guide) running `/add-build` did not find the `plan.md` that `/add-plan` committed. A push that does not land is not a stop; on a `done` run it becomes the result's `reason`. The code branch keeps its own publish stop.

## [1.13.0] - 2026-12-18

### Added
- **Standalone root `agent-mode/` orchestration layer (0141F):** extracted the orchestration hub (`agent-mode/README.md`), per-harness guides (`agent-mode/harnesses/claude-code.md`, `agent-mode/harnesses/antigravity.md`), and portable Agent Skills (`agent-mode/skills/codeadd-pm/SKILL.md`, `agent-mode/skills/codeadd-tech-lead/SKILL.md`) to the repository root with strict 3-layer separation (read-only PM & Tech Lead, Layer 3 coding sessions in dedicated worktrees), PM merge approval gate, configurable autonomy levels (`Supervisionado`, `Balanceado` default, `Autônomo`), universal irreversible-action guardrails, and enforceable Claude Code `--disallowedTools` / `--allowedTools` guidance.

### Changed
- **Slimmed `framwork/.codeadd/agent-mode/` to `result.schema.json` only:** consumer installs and updates now ship only `.codeadd/agent-mode/result.schema.json` (byte-identical) and automatically prune the 5 obsolete orchestration files (`README.md`, `harnesses/`, `roles/`) on `codeadd update`.
- Updated `/add-help`, `/add-wiki`, `add--agent-notion`, `add--ecosystem`, `AGENTS.md`, `README.md`, `cli/README.md`, and web docs i18n copy (`en.ts`, `pt-br.ts`) to point at `agent-mode/` in the repository and `.codeadd/agent-mode/result.schema.json` at runtime.

## [1.12.1] - 2026-12-13

### Fixed
- **npm publish via trusted publishing:** the release workflow now publishes `codeadd` to npm with OIDC trusted publishing instead of a stored npm token. 1.12.1 carries the same content as 1.12.0 (Antigravity agent-mode), whose npm publish failed; 1.12.0 stays unpublished on npm.

## [1.12.0] - 2026-12-13

### Added
- **Antigravity agent-mode & v2 injection:** `antigrav` now receives full v2 feature and plugin injection — including `agent-mode` across all 12 commands — installed as command-skills under `.agents/skills/<cmd>/SKILL.md`. Unbaked Antigravity command-skills build to `framwork/.antigravity/skills/` and overlay `.agents/skills/` via a deduplicated two-pass copy, leaving baked output for `codex`, `zcode`, and the other providers byte-identical.
- **Per-harness agent-mode guides & README hub:** `.codeadd/agent-mode/README.md` is now a shared hub (preserving sections 1–10) backed by dedicated harness guides at `.codeadd/agent-mode/harnesses/claude-code.md` and `.codeadd/agent-mode/harnesses/antigravity.md` (covering `agy -p` under Google's 2026-12-01 terms, AI Pro/Ultra login, `--conversation`, `--json-schema` file path, `stderr` and artefact checks, Gemini-only model enforcement, and model maps).
- **Workbench Antigravity agents:** internal workbench builds (`npm run setup`) now generate Antigravity subagents into `.agents/agents/` without a `model:` field.

### Fixed
- **Frontmatter-safe slot injection:** `renderSlotRegion` skips leading YAML frontmatter on commands, preventing `---` anchors on `add-wiki` and `add-qa-setup` from injecting inside `SKILL.md` frontmatter.
- **Shared `.agents/` modify & warnings:** removing `antigrav` with `codeadd modify` restores baked command-skills when `codex` or `zcode` remains installed, and `warnUninjectedProviders` no longer emits uninjected warnings for `antigrav`.

### Changed
- Synced ecosystem documentation (`AGENTS.md`, `README.md`, `cli/README.md`, and web i18n copy) for Antigravity agent-mode and workbench agents.

## [1.11.0] - 2026-11-28

### Added
- **antigravity-compat:** the Antigravity provider now installs skills and commands-as-skills to `.agents/`, the 22 subagents to `.agents/agents/`, and the docs MCP in `.agents/mcp_config.json`. `codeadd update` moves an older `.agent/` install to `.agents/` (migration `0009-antigrav-native-root`), removing only files the installer owned. Other providers' built output is unchanged.

## [1.10.1] - 2026-11-17

### Fixed
- **v1.10.0 was tagged but never published.** Its release pipeline failed on a changelog line that named the old docs location, so no GitHub Release or npm package exists for it. 1.10.1 carries all of the 1.10.0 content below, plus this fix.
- The framework release command now creates `.codeadd/.temp/` before its first temp-file write, and runs the docs-no-legacy check after the changelog promote and again before tagging, so a bad changelog line stops the release before the tag is pushed.

## [1.10.0] - 2026-11-16

### Added
- **docs-search-precision:** searching the delivery index and the knowledge-graph MCP now ranks results with BM25. Hits are lean and scored, cut by relevance and capped to a 2k-token budget, with `offset` paging and a bounded `get` for detail. `history` reads the exact node. The delivery index refuses an origin under the old, pre-docs-branch location, and `verify --repair` rewrites it to the current path.
- **pm-refinement-standard:** a refined card now holds Problem, What we expect and Acceptance criteria (WHEN/THEN). The brainstorm intent writer collects them and asks for missing parts before approval. In agent mode the PM role states the standard and the engineer reads the card body as the intent, with no separate intent subpage.
- **gitnexus-integration:** the optional gitnexus plugin has a freshness-aware dispatcher, graph-fresh sections in plan, hotfix and diagnose, and a delivery-history bridge. `/add-review` runs `detect_changes` once over the diff and the reviewer uses graph impact. `/add-setup` registers the MCP by hand and shows the PolyForm Noncommercial license. The `/add-done` re-index skips the AGENTS.md block.

### Fixed
- gitnexus review findings: frozen slot map and guards for legacy string values.

## [1.9.4] - 2026-11-16

### Fixed
- The QA seed in `.codeadd/qa/` is no longer left ignored by a managed `.gitignore` block written before `!.codeadd/qa/` existed, including a project upgrading from 1.9.3. `codeadd update` (the migration) now syncs the block even when the project is already up to date (it used to return first), adding the line once and never twice. `/add-qa-setup` adds the line to the managed block itself when `git check-ignore` still matches the seed.

## [1.9.3] - 2026-11-13

### Added
- `/add-qa-setup` now studies your project before it writes anything: the auth model (none, session, OAuth, API key, magic link), the data stores, the services and how they boot, the seed, fixture and migration scripts you already have, and the env vars they need. It asks only what it could not infer and generates a project-specific QA seed in `.codeadd/qa/`, tracked in git and free of secrets: the seed and its README name env vars, never values. The tracked `.codeadd/settings.json` holds only `qa.seed.command` and `qa.seed.env`, the list of env var names. A project with no auth is a valid result: the seed prepares services and data and reports no identity.
- Every QA run executes the seed first and uses what it prints: one JSON object on its last stdout line (`ready`, `baseUrl`, `identity`, `data`). A missing or failing seed stops QA with "run `/add-qa-setup`" and attempts no sign-in. A fresh clone runs QA without `/add-qa-setup` once the env vars named in `qa.seed.env` are set.
- The seed evolves per feature, only with the `qa-pipeline` feature on: `/add-plan` writes a `## QA Seed Update` block when a feature needs new QA data, `/add-build` applies it in the same PR and checks that new screens have the data they need, and `/add-review` checks the same coverage. With the feature off, no command or skill carries these instructions.
- The managed `.gitignore` block now carries `!.codeadd/qa/`, so the seed is committed.

### Changed
- **BREAKING for QA users:** `qa.authSeed` is gone, with no fallback and no compatibility path. `codeadd update` runs migration `0008` and removes it from `.codeadd/settings.json` and from `.codeadd/settings.local.json`, then prints a BREAKING notice. **Rerun `/add-qa-setup` in every project that uses QA:** the QA setup contract changed, so `SETUP_QA_STALE` is expected once. If the removed key held a credential and was ever committed, git history keeps it — rotate it. The 1.9.2 entry below is left as it was written.
- Migration `0007` is now a no-op that keeps its id, and `codeadd docs migrate` drops the retired key instead of moving it.

## [1.9.2] - 2026-11-12

### Security
- **`qa.authSeed` is no longer kept in `.codeadd/settings.json`, which is committed.** It now lives in `.codeadd/settings.local.json`, a gitignored file the managed `.gitignore` block names explicitly. `codeadd update` moves an existing value for you (migration `0007-move-qa-auth-seed`), `codeadd docs migrate` writes it there too, and `/add-qa-setup` reads and writes it there. The value is never printed. **If a password was ever committed — in `.codeadd/settings.json`, or in the QA config file of the layout before the docs branch — rotate that test password:** git history keeps what was committed, and moving the key does not rewrite it. `git log -S authSeed -- .codeadd/settings.json` shows whether it was. Re-run `/add-qa-setup` once: the setup contract changed, so `SETUP_QA_STALE` is expected.

### Fixed
- The framework's own sync can no longer leave a tracked top-level docs folder on the code branch. `/add-framework--sync` declares what it may write, stops before it starts when such a folder is tracked, re-checks at the end, and never stages with `git add -A`. The zero-legacy guard now fails on a tracked path under that folder whatever its content.
- `codeadd docs migrate` always says what it did: every run ends with a summary between `--- MIGRATION SUMMARY ---` and `--- END MIGRATION SUMMARY ---`, including a run that moved nothing and the reason, and a dry run worded as "would".
- `codeadd docs migrate` lists the code that still reads a moved path, as `file:line` under `needs update` (and `NEEDS_UPDATE=<n>`), without touching it, and its prompt tells your agent to fix them.
- `codeadd docs migrate` stamps `schema:` on a legacy document only when deterministic checks pass, and lists every other document with one reason in `.codeadd/docs/migration-report.md` (`DOCS_STAMPED`, `DOCS_UNSTAMPED`, `MIGRATION_REPORT`). It never invents a provenance hash. A changelog file named `NNNNCHG.md` is now moved with the rest.

### Changed
- The agent-mode guide says what a headless `claude -p` run needs: write access to the provider skills folder and `Bash(node:*)`, granted with `--allowedTools`. `bypassPermissions` is not the recommended default.
- A release now promotes `## [Unreleased]` of this file to the released version in the version-bump commit, and the tag script refuses a stable version whose section is missing.

## [1.9.1] - 2026-11-11

### Fixed
- The release pipeline runs the tests before the `--package` build, so a failing test stops a release before anything is packaged.
- Leftover plan and brainstorm files that a post-sync commit had put on the code branch are gone from it. Code Addiction documents live on the docs branch only.

## [1.9.0] - 2026-11-11

### Added
- The docs branch. Every output Code Addiction writes (plans, feature docs, wiki, QA reports, changelog, the delivery index) now lives in `.codeadd/docs/`, a git worktree of the orphan `codeadd-docs` branch in your own remote. Code pull requests no longer carry any Code Addiction document. `status.cjs` prepares the worktree and prints one `DOCS=` line (it never fails on this step), code worktrees see the docs through a link, and `/add-done` commits and pushes the branch. Nothing deletes `codeadd-docs`.
- The docs-guard: an output written outside `.codeadd/docs/` is moved there silently at close-out, so it never reaches a code PR.
- `codeadd docs migrate [--dry-run]`: an optional, idempotent command for a project that kept its Code Addiction outputs in the code branch. It moves them into the docs branch in one commit there, stages the deletions in your code branch without committing them, and ends by printing `DOCS_LEGACY=<n>` and a ready-to-paste, provider-agnostic prompt (between `--- AGENT PROMPT ---` and `--- END AGENT PROMPT ---`) for your own agent. The command runs no agent and stamps no version; the prompt brings legacy documents to the current standard and stamps them. `codeadd update` does not run it.
- `schema:` on every generated markdown document: the version of the document format (currently 1), not the package version. A document without it is schema 0, a legacy document; JSONL outputs carry a per-line `v` instead.

### Changed
- **Re-run `/add-qa-setup` in every project that uses QA.** The ignore for the QA run output moved to the docs branch, so the setup contract changed and `SETUP_QA_STALE` is expected once.
- Agents searching the docs with `rg`, Grep or Glob must pass `.codeadd/docs/` explicitly, because those tools skip git-ignored paths.

## [1.8.1] - 2026-10-30

### Fixed
- The Notion integration of 1.8.0 was more than asked for. It is now one instruction-only agent-mode skill, `add--agent-notion`: the PM agent (or the engineer when there is no PM) builds the board with you once, keeps each card current at every pipeline milestone and always names work `<id>-<slug>`. `/add-setup` no longer offers a `notion` item and `add--settings` no longer has the key (a project that already recorded it keeps a harmless key). `codeadd update` now removes the folders it empties, so the two old Notion skill folders go from every provider directory. A project that had the old local board finds the migration order in section 10 of the agent-mode guide: move the in-progress and pending cards to Notion first, then delete `.codeadd/board.json`, `~/.codeadd/<key>/board/` and the remote `board` branch, the branch last.

## [1.8.0] - 2026-10-30

### Added
- Optional Notion tracking for agent mode, as two instruction-only skills (no script, no API client, no sync). `add--notion-setup` builds the cards database and a `Como funciona` page that holds the workflow rules, and links each provider's MCP configuration; `add--notion` has agents read that page first and move cards along the pipeline. `/add-setup` offers a new `notion` item, recorded in `setup.offered`; the agent-mode guide has a new section 10 and the two role files one paragraph each. Without Notion nothing changes.

### Removed
- The `board` feature, the backlog board and everything around it: the `board` option of `codeadd features`, the fragments injected into six commands, the backlog scripts (`backlog-cli.cjs`, `backlog-commit.cjs` and the rest), the `add--backlog` skill, the agent-mode board guide and the ticket field of the agent-mode result block. Feature folders are now named `<id>-<slug>` and the allocator (`feature-id.cjs`, renamed from `backlog-id.cjs`) counts feature folders only; old `NNNNB` ids are still read, never given out. A legacy `ticket:` field in a document stays valid. Migration `0006-retire-board` drops the `board` flag on `codeadd update` and notes it once. **It leaves `.codeadd/board.json`, the `board` branch and the clone under `~/.codeadd` untouched — your tickets stay where they are, readable as plain files.**

## [1.7.0] - 2026-10-25

### Added
- Open source governance files (`CONTRIBUTING`, `CODE_OF_CONDUCT`, `SECURITY`, `SUPPORT`)
- GitHub templates for issues and pull requests
- CI and release workflows
- Root-level README for public onboarding
- Agent team section (`## 10`) in the agent-mode guide, and two role files, `roles/product-pm.md` and `roles/chief-engineer.md`
- Agent-mode board management guide (`agent-mode/board-management.md`): who writes the board, how each stage is mirrored to an external tracker, and how concurrent writes behave
- `/add-wiki` writes a fixed `## Stack Conventions` table (tenancy, DI, barrels, layering, validation, ORM / data access, entity language) in the wiki's `conventions.md`, with detection defined once in `add--architecture-discovery`. `/add-wiki update` backfills it once into an older wiki and never overwrites a `decided` row. The AGENTS.md `Multi-tenancy:` line appears only after a full `/add-wiki` run, since `update` never regenerates the Architecture Contract
- `/add-brainstorm` on a repo with no code and no `AGENTS.md` takes a greenfield path: one five-item foundations question (stack, tenancy, layering, validation, ORM) with recommendations, then writes `conventions.md` (`## Stack Conventions`, rows `decided`), a minimal wiki `index.md` and `.meta.json`, and a minimal `AGENTS.md`. "Keep discussing" writes nothing and a repo with no commit no longer stops at `status.cjs`. Other repos are unchanged. After it, make a first commit before `/add-new`; the next `/add-wiki` run confirms or flags the `decided` rows against code

- `.codeadd/settings.json`: one project settings file, committed, with one section per command (new skill `add--settings`). `/add-qa-setup` now keeps its values, receipt and decision log in the `qa` section and no longer writes a separate QA config or receipt file; `qa-preflight.cjs` and `status.cjs` read it. Migration `0005-qa-settings` converts an existing project on `codeadd update` without making it STALE; commit the new file afterwards
- `/add-setup`: guided onboarding. It checks the project, offers each feature and plugin with its benefit in one numbered list, and runs the setup pieces (tool installs, one `codeadd modify`, `/add-qa-setup`, `/add-wiki`) for the accepted items only. Decisions and reasons go in the `setup` section of `.codeadd/settings.json`. The install and update outros now point to it. Run it once after `codeadd update`.

### Removed
- Five generic skills no command or agent loaded: `add--stripe`, `add--plan-based-features`, `add--optimizing-git-workflow`, `add--project-scaffolding`, `add--skill-creator`. **`codeadd update` deletes them from your install, local edits included.** To author skills, install the native plugin: `/plugin install skill-creator@claude-plugins-official` (marketplace: `/plugin marketplace add anthropics/claude-plugins-official`)

### Fixed
- The managed `.gitignore` block no longer ignores `.codeadd/wiki/` or `.codeadd/settings.json`, a fresh clone that carries only `board.json`, `settings.json` and `wiki/` installs without `--force`, and an uninstall with a corrupted manifest keeps all three
- An existing board definitions file now gains the default statuses it lacks (`refining`, `shaped`, `planning`, `planned`, `in-review`, and `awaiting-release` when the release step is on), through `codeadd migrate` and on the write that names one. The pipeline's own status writes stop being refused as `unknown-status` on old boards; entries the user wrote are never edited
- `/add-done` runs from the linked worktree checked out on the feature branch for context, commit-push and the PR route; `--cleanup` there defers removing the worktree and the local branch and prints the commands. `--merge` still needs the primary checkout
- `done.cjs --commit-push` stages only the branch diff, untracked files beside it, the delivery folder and the close-out outputs; other uncommitted files stop the run with `DIRTY_UNRELATED=<path>` and are never staged
- `build-setup.cjs --worktree` copies the installed `.codeadd/` and provider folders into the new worktree and prints `COPIED=`
- Agent-mode guide: a hand-made worktree needs the framework copied or installed, and a destructive-command hook must allow `git push` and `gh pr merge` for `/add-done`
