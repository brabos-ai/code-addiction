# Code Addiction (ADD)
 
[![CI](https://github.com/brabos-ai/code-addiction/actions/workflows/ci.yml/badge.svg)](https://github.com/brabos-ai/code-addiction/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/codeadd.svg)](https://www.npmjs.com/package/codeadd)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

AI-powered development workflows that make you addicted to shipping code. Production-ready commands, scripts, and skills for AI coding assistants, with a single CLI installer.

**Official Framework Site**: [code.brabos.ai](https://code.brabos.ai) — your complete development workflow guide and documentation.

## Why this project exists

Most AI coding setups are fragmented across custom prompts, scripts, and editor-specific conventions.

Code Addiction standardizes this with:
- A shared core in `.codeadd/` (commands, scripts, skills, templates)
- Provider-specific integrations (Claude, Codex, Antigravity, Cursor, OpenCode, ZCode)
- A versioned installer (`codeadd`) with `install`, `update`, `modify`, `providers`, `uninstall`, `doctor`, and `validate`

## Quickstart

```bash
# install latest release
npx codeadd install

# install a specific version (e.g., v0.2.20)
npx codeadd install --version v0.2.20

# install from a release channel
npx codeadd install --channel beta

# install at user level (home directory)
npx codeadd install --global

# running install over an existing installation offers Modify / Update / Reinstall / Cancel
# instead of resetting it

# check environment health
npx codeadd doctor

# validate file integrity via SHA-256 hashes
npx codeadd validate

# repair missing or corrupted files
npx codeadd validate --repair

# update to latest release
npx codeadd update

# update to a specific version
npx codeadd update --version v0.2.14

# switch release channels while updating
npx codeadd update --channel stable

# edit providers, features and plugins in one interactive screen
npx codeadd modify

# list, add or remove providers (--global / --user apply here and to modify)
npx codeadd providers list
npx codeadd providers add cursor
npx codeadd providers remove cursor --force

# remove Code Addiction files from your project
npx codeadd uninstall

# list optional features
npx codeadd features list

# list available plugins (see docs for per-plugin setup)
npx codeadd plugins list

# serve the knowledge graph over MCP stdio (docs | artefacts)
npx codeadd mcp --corpus=docs

# move outputs kept in your code branch onto the codeadd-docs branch (run --dry-run first)
npx codeadd docs migrate --dry-run

# show installation configuration
npx codeadd config show
```

## Plugins

Plugins integrate external tools and skills into ADD commands — extending discovery, planning, and diagnosis with structural code navigation (`gitnexus`), adding live browser driving to QA validation (`playwright`, which works out of the box without any plugin), and consulting the design skills you install, `frontend-design` for visual direction and `ui-ux-pro-max` for style and palette data (`design`). Plugins are **disabled by default** — enable only after installing the external tool or skill.

See [code.brabos.ai/docs#plugins](https://code.brabos.ai/docs#plugins) for the full plugin catalog with install prerequisites and step-by-step setup.

## How it works

Code Addiction turns complex development into a guided, repeatable flow. Instead of figuring out *how* to build, you just follow the next command. The AI does the heavy lifting — you stay in control.

### The Development Trail

Every feature follows a clear path from idea to delivery. Pick the trail that fits your task:

```
Step        Command             What happens                        Output
───────────────────────────────────────────────────────────────────────────────
0. Explore  /add-brainstorm     Brainstorm ideas (read-only)        Initial concept
1. Discover /add-new            AI-guided feature discovery          about.md
2. Plan     /add-plan           Technical planning + UX contract     plan.md + design.md
3. Code     /add-build          Subagent-driven implementation       Working code
4. Review   /add-review         Code review + spec audit (+QA)       review-NNN.md
5. Done     /add-done           QA evidence, changelog, docs, merge  Merged branch
```

Steps 1-4 can also run unattended: approve `/add-brainstorm` with "deliver automatically" and each stage hands off to the next until `/add-build` runs its own final review and asks whether to open the PR. `/add-done` always waits for you.

Deploy is out of scope of a delivery: a delivery is code, migration files and tests in one merge, and deploying runs after `/add-done`, through your own deploy process.

Not sure which command to run next? `/add-help` answers which command to use and in what order, what each feature and plugin is and how to enable it, how to run from a bot, and the CLI lifecycle. It is a router and finishes no work. New here, or just ran `codeadd install` or `codeadd update`? Run `/add-setup`: it checks your project, offers each feature and plugin with its benefit in one list, and sets up the ones you accept.

### Choose your flow

Pick the shortest path that fits. Less ceremony, same quality.

```
COMPLETE  (complex features with UI)
  brainstorm --> new --> plan --> build --> review --> done
                         (design is produced inside /add-plan STEP add-plan.ux-design)

STANDARD  (features without complex UI)
  new --> plan --> build --> review --> done

LEAN      (small changes, quick tasks)
  new --> build --> done

AUTOMATIC  (one approval, no further interaction)
  brainstorm --> new --> plan --> build --> publish question
          (chosen at brainstorm's approval; build runs its own final review, then asks to publish)

EXPLORATION  (don't know where to start?)
  brainstorm --> new --> ...pick your flow above

EMERGENCY  (critical bug in production)
  hotfix --> done

TRIAGE  (ambiguous symptoms, unclear path)
  diagnose --> hotfix @report --> done
           (diagnose can also route to new, or stop at no-action)

ANALYSIS  (understand existing codebase)
  wiki / audit
```

> **That's it.** No config files to tweak, no boilerplate to write, no decision fatigue.
> Type the command, follow the AI, ship the feature. Repeat.

### Why teams get addicted

- **Zero ramp-up** — new devs ship on day one by following the flow
- **10x fewer decisions** — the framework already made the boring ones for you
- **Consistent output** — every feature gets discovery, planning, review, and docs automatically
- **Works with your stack** — NestJS, React, any database, any provider

## What gets installed

- Core: `.codeadd/`
- Optional providers:
  - Claude Code -> `.claude/`
  - Codex (OpenAI) -> `.agents/` (commands/skills, shared with Antigravity and ZCode; agents go to `.codex/`)
  - Google Antigravity -> `.agents/` (skills, commands as skills, agents in `.agents/agents/`, MCP in `.agents/mcp_config.json`)
  - Cursor -> `.cursor/`
  - OpenCode -> `.opencode/`
  - ZCode (Z.ai) -> `.agents/` (commands/skills, shared with Codex and Antigravity; agents go to `.zcode/`)

Commands and skills install to every provider you select. Subagents install to all six providers: Claude Code, Cursor, OpenCode, Codex, ZCode and Antigravity.

Feature injection (including `agent-mode`, `tdd-pipeline`, `qa-pipeline`, and `docs-pruning`) applies to Claude Code, Cursor, OpenCode, and Antigravity. Codex and ZCode keep baked human fallbacks under `.agents/skills/` unless co-installed with Antigravity. Consumer projects install only `.codeadd/agent-mode/result.schema.json` (the headless runtime output contract); the standalone orchestration layer — [agent-mode/README.md](./agent-mode/README.md), [harnesses](./agent-mode/harnesses/) (`claude -p`, `agy -p`), and Agent Skills ([`codeadd-pm`](./agent-mode/skills/codeadd-pm/SKILL.md), [`codeadd-tech-lead`](./agent-mode/skills/codeadd-tech-lead/SKILL.md)) — lives directly in this repository and is not installed into consumer trees.

Prompting Antigravity in pt-BR may be limited, according to Google's help (https://support.google.com/googleone/answer/16286513?hl=pt-BR); this note is kept or adjusted after the interactive smoke test.

## Repository structure

- `AGENTS.md`: project instructions read by AI coding assistants (replaces `CLAUDE.md` at the repo root)
- `agent-mode/`: standalone Agent Mode orchestration layer — [hub](./agent-mode/README.md), [per-harness guides](./agent-mode/harnesses/), and [role skills](./agent-mode/skills/) (`codeadd-pm`, `codeadd-tech-lead`), consumed directly from the repository (never installed into consumer projects)
- `cli/`: installer CLI published as `codeadd`
- `mcp/`: the knowledge-graph MCP server (two corpora, selected by `--corpus`), shipped in the npm package
- `framwork/`: framework payload copied into target projects by the installer
  - `framwork/.codeadd/plugins/`: plugin asset source tree (fragments and skills per plugin)
- `workbench/`: internal-layer source for the framework's own commands, skills and agents, with its own build pipeline (compiles to `.claude/`, `.opencode/`, `.agents/` and `.codex/` at the repo root, gitignored)
- `.codeadd/docs/`: every Code Addiction output, a git worktree of the `codeadd-docs` branch (kept out of code PRs); `deliveries/` holds closed-out plan archives and `delivered.jsonl` is the delivery index every close-out appends to
- Projects that still keep these outputs in their code branch can move them with `npx codeadd docs migrate` (run `--dry-run` first)

## Compatibility

- Node.js >=22.19.0 (Node 24 LTS recommended) — the floor the shipped runtime and locked dependencies require
- GitHub-hosted releases for distribution
- Works on Windows, macOS, Linux (native Node runtime — no Bash required)

## Development

Requires Node.js >=22.19.0; Node 24 LTS is recommended. Local test runs execute in
isolated Linux Docker via `scripts/run-tests.js` (no Bash required).

```bash
npm ci                              # root tooling (pins the lock)
npm --prefix cli ci                 # CLI dependencies (vitest)
node scripts/build.js               # compile product provider files + sidecars
node scripts/build-workbench.js     # compile this repo's own pipeline

npm test                            # full framework suite (cli + scripts + package) via scripts/run-tests.js
npm run test:cli                    # CLI suite (vitest)
npm run test:scripts                # root native script suite (node --test)
npm run test:all                    # all suites (cli + scripts + package)
npm --prefix cli run test:package   # pack + install + execute the CLI bin

npm run release                     # maintainers: tag, GitHub release, CLI publish
```

`npm test`, `npm run test:cli`, `npm run test:scripts`, and `npm run test:all`
all go through `scripts/run-tests.js`, copy the checkout into an isolated
Linux Docker container, and work across Windows, macOS, and Linux hosts.

## Contributing

Contributions are welcome. Start here:
- [Contributing guide](./CONTRIBUTING.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Security policy](./SECURITY.md)

## Official Pages

- **Framework**: [code.brabos.ai](https://code.brabos.ai)
- **Repository**: [github.com/brabos-ai/code-addiction](https://github.com/brabos-ai/code-addiction)
- **NPM Package**: [@codeadd](https://www.npmjs.com/package/codeadd)

## Support

- Official site: [code.brabos.ai](https://code.brabos.ai)
- Open a [GitHub Issue](https://github.com/brabos-ai/code-addiction/issues)
- See [SUPPORT.md](./SUPPORT.md)
