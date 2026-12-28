# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project follows Semantic Versioning.

## [Unreleased]

## [1.16.1] - 2026-12-28

### Changed
- **`/add-done` context diet, slice 1 (#216):** the 7 rare or off-route chapters (`ask-route`, `epic-validation`, `hotfix-receipt`, `pr-route`, `promote-qa`, `recovery-route`, `resume-route`) are now loaded on demand, while the 3 chapters the common local route always runs (`changelog`, `delivery-index`, `local-merge`) stay inline. `/add-done` start size drops 46.2% (99,558 B to 53,542 B), `/add-done` cache reads and cost go down, and benchmark acceptance stays 5/5.

### Fixed
- **Domain skills handoff to the main thread and dispatched agents (#217):** `/add-plan`, `/add-build`, and `/add-review` resolve `- Skills:` paths and presets through `feature-skills.cjs` (`--inline`), so the main thread and every dispatched agent receive the full `SKILL.md` and preset content. Failed bootstrap paths are recovered automatically, inline truncation is detected, `doc-gate.cjs` and `--check` verify rubric and block evidence, and audit rubric findings are routed in `/add-review`. Behavior is identical across all 6 providers, and output for features without `- Skills:` stays byte-identical to v1.16.0.

## [1.16.0] - 2026-12-27

### Added
- **Self-contained `landing` plugin (off by default):** bundles `add--landing-pages` and four conversion presets (`saas-modern`, `minimal`, `vsl`, `infoproduct-launch`) covering CRO, direct-response copy, offer architecture, CWV/SEO/a11y/tracking, token-respecting conversion guidance, and an audit rubric, with MIT attributions. Enable via `/add-setup`, `codeadd plugins enable landing`, or `codeadd modify --enable-plugin landing` with no external tool.
- **Optional `detect` and recursive plugin skill delivery:** plugins without a `detect` probe are treated as available everywhere (no missing-tool warnings in `plugins list`, `modify`, `install`, or `update`), and `activateSkills` recursively copies nested skill `references/` across all 6 providers while stripping HTML comments and resolving placeholders.
- **Generic `Skills:` handoff:** `/add-brainstorm` records `- Skills:` in the intent file (`brainstorm-intent` schema) and `/add-new` carries it into `about.md` (`feature` schema), and `/add-plan`, `/add-build`, and `/add-review` load listed domain skills and pass them to dispatched subagents across all 6 providers (gracefully continuing if uninstalled).
- **Dedicated `design.md` landing page block:** `feature-design` supports an optional `## Landing Page — Structure & Copy (preset: <name>)` section before `## Design Contract`, with a scoped `add--doc-schemas` voice exception limited to that block while keeping mandatory honest scarcity and verifiable proof.

## [1.15.0] - 2026-12-24

### Upgrading from 1.14.0
- **The `design` plugin now needs the `frontend-design` skill (Anthropic) and no longer uses `ui-ux-pro-max`.** With the plugin on, `codeadd update` runs migration `0010-design-frontend-design`. When `frontend-design` is installed the plugin keeps working with nothing to do. When it is missing, the plugin stays on without effect, and the migration prints what to do: install the skill, then run `codeadd plugins enable design`; or run `/add-setup`, which offers both and asks first. The CLI installs no skill, and your `ui-ux-pro-max` skill is not touched.

### Changed
- **The `design` plugin takes its look from `frontend-design`:** in a new project with no design system it decides style, palette and typography when `/add-plan` designs the screens. A project that already has screens or a design system keeps its own look, and the plugin adds nothing there. The plugin needs no Python and no longer adds anything to `@ux-layout-agent` and `@ux-agent`.
- **`/add-setup` offers `frontend-design` for a `design` plugin that is on without it,** and re-applies the plugin after the install.

### Added
- **`design-skills.cjs`:** finds the skill in the project, the home folder and Claude's installed plugins, tells a new project from an existing one, and prints the line `@ux-flow-agent`'s prompt carries. `/add-plan` copies it instead of searching and deciding. In a new project without the skill it prints a notice that `/add-plan` shows you.
- **A plugin that is on without its tool says so every time:** `codeadd update` and `codeadd modify` name the command that shows what to install, and `codeadd plugins list` marks the plugin as having no effect.

### Fixed
- `@ux-flow-agent` and `@ux-layout-agent` write their documents with the file tool, because a headless run denies a heredoc or a script.

## [1.14.0] - 2026-12-24

This release makes `/add-plan` and `/add-build` follow their own steps by script instead of by memory, so a headless run (agent mode, or any run with no one watching) cannot skip a step or mark one done by hand. In the project's own benchmark every run since these changes delivers the feature with all acceptance tests passing.

### Upgrading from 1.13.0
- **A TDD build that started on 1.13.0** (`tdd-pipeline`, `tasks.md` with `T-TEST-NN` tasks) has no `<area>: tests` line in its ledger. `review-package.cjs` and the closing check now ask for one: dispatch `@test-agent` for each area and commit its tests with `batch-commit.cjs` before the area is validated or a fix round is re-reviewed.
- **A plan written on 1.13.0** whose test cases are numbered `T01` keeps working in `/add-build`. Re-running `/add-plan` on it renumbers the cases `C01`, `C02` and lists them on each `T-TEST-NN` line, because `interface-check.cjs` now refuses a TDD plan without them.
- **A ledger line that closes a task** (`T0N: complete`, `<area>: tests`, `<area>: validated`, `Publish:`) can no longer be appended by hand: only `batch-commit.cjs` and the steps that produce it write them. Lines already in the ledger are not re-checked.

### Changed
- **Plan checks run as scripts:** `/add-plan` runs `interface-check.cjs` (each `Consumes` matches the `Produces` it names, TDD order, every spec case covered by a `T-TEST-NN` task, no duplicate test task) and `/add-new` and `/add-plan` run `doc-gate.cjs` for the document's frontmatter and sections.
- **One call closes a task:** `batch-commit.cjs` runs the task's verify commands, stages the task's files, commits with `Task-Id` and `Feature-Id` trailers and writes the ledger line, filling in the commit range, `BUILD_STATUS` and the test count itself. A failing verify commits nothing.
- **Test-first is checked:** spec cases are numbered `C01`, `C02`; each becomes one test named with its ID, a `T-TEST-NN` commit must fail (`--expect-red`) and name a test for each of its cases, and `@test-agent` runs after an area's last task and before its validator, asked to cover every exported function of the area.
- **The build closes with one check:** `close-check.cjs`, run after the Final Review, compares `tasks.md` with the ledger and lists everything still missing (a task's `complete` line or tick, an area's `tests` or `validated` line, a fix round's re-review), each with what to do.
- **Lighter commands:** `/add-build` reads its DEVELOPMENT, CORRECTION, fix-dispatch and epic-close parts only when the run needs them, and loads `add--subagent-driven-development` only in SUBAGENTS mode (start context about 130 KB, from about 165 KB). `/add-plan` no longer loads `add--plan-review` or `add--tasks-checklist` itself and skips the second review when the first is `ok`. `add--doc-schemas` is split into one file per schema.
- **Headless runs:** agent mode pushes the docs branch at every close, never skips a step because of a budget or turn limit, writes files only with the file tools, and avoids the shell forms an engine denies (shell variables, `$(...)`, chained commands, `cd`). `/add-build` asks before any `gh` call and records the publish question in the ledger.
- **`/add-done` and `/add-pull-request` run only when you name them on Claude Code** (`disable-model-invocation: true`). Other providers are unchanged.
- **Claude Duet guide:** `agent-mode/harnesses/claude-duet.md` explains how to run the PM and Tech Lead channels in Claude Duet.

### Fixed
- A single-area `/add-build` now runs the area validator before the commit.
- The Final review line is numbered by the script, so it cannot cite a review that does not exist.
- `doc-gate.cjs` accepts `None` alone under `## Relations`.

### Internal
- Dependencies: `@clack/prompts` 1.9.0 in the CLI, `vitest` and `@vitest/coverage-v8` 5.1.2 for development, `astro` 7.4.7 for the website.
- End-to-end benchmark in `scripts/bench/` (`bench.cjs`, `measure.cjs --tokens`) and a context budget for every command, checked in CI (`scripts/context-budget.cjs`).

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
