# add

CLI installer for [Code Addiction (ADD)](https://github.com/brabos-ai/code-addiction).

## Install and run

```bash
# interactive install
npx codeadd install

# install with no prompts (bots, CI): --providers is required, "none" installs the core only
npx codeadd install --providers claude,codex --enable-feature qa-pipeline

# change an installed project with no prompts
npx codeadd modify --providers claude --force --disable-feature tdd-pipeline

# install from main branch
npx codeadd install --version main

# install from a specific tag
npx codeadd install --version v2.0.1

# update installed files to latest release
npx codeadd update

# environment checks
npx codeadd doctor

# integrity checks
npx codeadd validate

# repair integrity issues by restoring from release
npx codeadd validate --repair

# remove installed files
npx codeadd uninstall
npx codeadd uninstall --force
```

## Commands

- `install`: install core and selected provider files
- `install --providers <a,b|none>`: choose providers up front; required when stdin is not a terminal
- `install --enable-feature|--disable-feature|--enable-plugin|--disable-plugin <name>`: change features and plugins on top of the defaults (repeat the flag or use commas)
- `install --no-gitignore`: skip the `.gitignore` block
- `install --force`: overwrite existing `.codeadd/` or provider files without asking (an installation already registered is changed with `modify` or `update`)
- `modify --providers <a,b|none>`: set the final provider set with no prompt (removing one needs `--force`)
- `modify --enable-feature|--disable-feature|--enable-plugin|--disable-plugin <name>`: turn features and plugins on or off with no prompt
- `features list`: print the feature states (prints and exits when stdin is not a terminal)
- `install --version main`: install from GitHub `main` branch
- `install --version <tag>`: install from a specific GitHub tag
- `update`: update installed files to latest GitHub release
- `uninstall`: remove files installed by ADD from current project
- `doctor`: verify Node, Git, and ADD installation health
- `validate`: verify file hashes from `.codeadd/manifest.json`
- `validate --repair`: restore missing or modified files
- `config show`: print current ADD installation config
- `config show --verbose`: config + release update check

The `board` feature is gone. Migration `0006-retire-board` drops the `board` flag from an installed project on `update` and leaves `.codeadd/board.json`, the `board` branch and the clone under `~/.codeadd` untouched.

## Docs branch

Every output Code Addiction writes (plans, feature docs, wiki, QA reports, changelog, delivery index) lives in `.codeadd/docs/`, a git worktree of the orphan `codeadd-docs` branch in your project's own remote. Code PRs carry no Code Addiction document.

- `status.cjs` prepares the worktree and prints one `DOCS=` line with the outcome. It never fails on this step: with no remote or no network, work continues locally. Code worktrees see the docs through a link.
- `/add-done` commits and pushes `codeadd-docs`. No command, uninstall or migration deletes the branch.
- The docs-guard moves an output written outside `.codeadd/docs/` into it, silently, at close-out.
- `rg`, Grep and Glob skip git-ignored paths: pass `.codeadd/docs/` explicitly when you search the docs.
- The ignore for the QA run output lives on the docs branch, so re-run `/add-qa-setup` once in a project that uses QA.

### `schema:`

Every generated markdown document carries `schema: 1` in its frontmatter. It is the version of the document format, not the package version, and it moves only when the format changes. A document without it is schema 0 (legacy). JSONL outputs carry a per-line `v` instead.

### Migrating a project

For a project that still keeps its Code Addiction outputs in the code branch. It is optional, idempotent, and `update` never runs it.

```bash
# see what would move, change nothing
npx codeadd docs migrate --dry-run
# move it
npx codeadd docs migrate
```

- It prepares the docs worktree, copies the outputs into it and makes one commit on `codeadd-docs`. It never pushes.
- On the code side it stages the deletions and stops. It never commits: review and commit them yourself.
- It ends with `DOCS_LEGACY=<n>` and, when `n` is above zero, a prompt between `--- AGENT PROMPT ---` and `--- END AGENT PROMPT ---`. Paste it into your own agent: it brings every document without `schema:` to the current standard and stamps the version. The command runs no agent and stamps nothing itself.
- Running it again prints `MIGRATED=already`.

## Without a terminal

When stdin is not a TTY, nothing is ever asked: the command finishes, or exits 1 with a message
naming the missing flag. `install` needs `--providers`; scope is `project` (`--global` for the home
dir), the `.gitignore` block is written, features take their defaults and no plugins are enabled.
Removing a provider and overwriting existing files need `--force`. A plugin whose tool is not
detected is applied last, after everything else, and the command exits 1 naming it. `update` needs
no flag. See `codeadd --help` for every flag.

## What gets installed

- Core (`.codeadd/`): always installed
- Provider integration (optional, selected interactively):
  - Claude Code -> `.claude/`
  - Codex (OpenAI) -> `.agents/`
  - Google Antigravity -> `.agents/` (skills, commands as skills, agents in `.agents/agents/`, MCP in `.agents/mcp_config.json`)
  - Cursor -> `.cursor/`
  - OpenCode -> `.opencode/`

An Antigravity install made by an earlier release lives under the legacy `.agent` directory. `codeadd update` moves it to `.agents/` and removes only the files the installer wrote there; `codeadd migrate` finishes the move after an update. Re-running `codeadd install` over such a project does not run migrations.

Feature injection (including `agent-mode`) applies to Claude Code, Cursor, OpenCode, and Antigravity. Codex and ZCode keep baked human fallbacks under `.agents/skills/`. Inside `.codeadd/agent-mode/`, `codeadd install` and `codeadd update` install only `result.schema.json` (the headless runtime output contract); the standalone orchestration layer — `codeadd-pm` and `codeadd-tech-lead` Agent Skills and per-harness guides — lives in the repository at https://github.com/brabos-ai/code-addiction/tree/main/agent-mode.

## Runtime

Installed framework scripts run on Node — `node .codeadd/scripts/<entry>.cjs` — so no
Bash, WSL or Git-Bash is required on any platform.

## Requirements

- Node.js >= 22.19.0 (Node 24 LTS recommended)
- Windows, macOS or Linux — plain Node, no shell prerequisite

## Development

The framework scripts and their suites run on Node's own runtime — no Bash, no Docker.

```bash
npm ci                    # root tooling
npm --prefix cli ci       # CLI dependencies (vitest)

npm test                  # CLI suite through scripts/run-tests.js
npm run test:scripts      # root native script suite (node --test)
npm run test:all          # both of the above
```

## Links

- Repository: https://github.com/brabos-ai/code-addiction
- Issues: https://github.com/brabos-ai/code-addiction/issues
