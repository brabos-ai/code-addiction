# Plan: agent-mode-antigravity (0140F) — Headless bot mode and per-harness guides for Antigravity (`agy -p`)

> **Status:** implemented
> **Layers:** both
> **Type:** cross-cutting
> **Created:** 2026-12-12
> **Delivery:** confirm
> **ID:** 0140F
> **Target Release:** v1.12.0
> **Card:** https://app.notion.com/p/434e0000aeae8195bdcde435a513aad6

---

## Objective

[from intent card, no design document — copied verbatim from the card's `## Objetivo`]

> Um bot (por exemplo, o Engineer do Grok Bot na VPS) roda o fluxo do framework pelo Antigravity com o plano AI Pro ou Ultra do Maicon, do mesmo jeito que já roda pelo Claude Code: chama um comando, recebe o resultado estruturado, retoma a conversa certa depois de uma parada e segue até o review. O modo de agente passa a ter instruções por harness, uma para o Claude Code e outra para o Antigravity, e os comandos do Antigravity respondem no formato de bot.

**When this build is done:** installing or updating a project with `--providers antigrav --enable-feature agent-mode` delivers all 12 `agent-mode` commands as Antigravity skills under `.agents/skills/<cmd>/SKILL.md` with bot wording (numbered question batches with recommendations, no interactive tool, no continuation offer) and valid YAML frontmatter; toggling features on Antigravity uses the v2 slot engine without touching `framwork/.agents/` or altering any byte built for `claude`, `codex`, `cursor`, `opencode`, or `zcode`; `.codeadd/agent-mode/` ships a shared hub (`README.md`) plus dedicated per-harness guides (`harnesses/claude-code.md`, `harnesses/antigravity.md`) with proposed model maps, Google terms compliance (01/12/2026), Gemini-only model enforcement, and headless `stderr`/artefact verification; and a real `/add-plan` → `/add-build` → `/add-review` flow passes via `agy -p` on the VPS.

## Context

`0083F` (v1.11.0, `2026-11-28T192958-PLAN--antigravity-compat`) moved Antigravity onto its native `.agents/` root and shipped all 22 subagents in `.agents/agents/`, but explicitly excluded headless bot execution (`agy -p`) and `agent-mode` feature injection because of Google's prior consumer terms. On 2026-12-01, Google updated the Antigravity terms so calling unmodified `agy` as a tool or subagent from another harness — including headless `agy -p` — is permitted under AI Pro / AI Ultra subscriptions.

**Every product decision here was taken in the document below. This plan does not re-derive them — it points at it and records leftover implementation choices in `## Validated Decisions`.**

| Document | Carries |
|---|---|
| `.codeadd/docs/brainstorming/2026-12-12T190000-agent-mode-antigravity-intent.md` | The refined Notion card 0140F: Problem, Objective, product vision, proposed model map, Decisions 1–11, Prerequisite, Open (`Nenhum`), Acceptance Criteria (WHEN/THEN), and dogfooding instructions. Carries no YAML `path:`/`delivery:` frontmatter, so this is a full plan with `Delivery: confirm` |

**Prior art this builds on:**
- `2026-11-28T192958-PLAN--antigravity-compat` (0083F, live) — put Antigravity on `.agents/`, introduced `framwork/.antigravity` for agents, and established the most-specific-root rule in `exclusiveFiles`.
- `2026-10-09T184411-PLAN--agent-mode-feature` (0038B, live) — introduced the `agent-mode` feature, 42 `agent-mode.*` slots across 12 commands, `add--human-interaction` / `add--agent-interaction`, and `bakeSlotFallbacks` for uninjected providers.
- `2026-10-08T193103-PLAN--product-agent-mode-claude-code` (0031B, live) — introduced `.codeadd/agent-mode/result.schema.json` and `.codeadd/agent-mode/README.md`.

*(Note: `.codeadd/docs/strategy/` is not present in this checkout; context was loaded from `AGENTS.md`, `framwork/.codeadd/skills/add--ecosystem/SKILL.md`, `framwork/.codeadd/skills/add--resource-path-convention/SKILL.md`, the intent file, prior delivered plans, the artefact graph, and live `agy 1.5.30` verification.)*

## Global Constraints

- Backward compatibility is mandatory for `claude`, `codex`, `cursor`, `opencode`, and `zcode`: no change to command names, artefact paths, or defaults; their built trees (`framwork/.claude`, `framwork/.agents`, `framwork/.codex`, `framwork/.cursor`, `framwork/.opencode`, `framwork/.zcode`) and all three build sidecars (`injection-points.json`, `contracts.json`, `artefact-graph.json`) stay byte-identical to `main` (user request; `cli/tests/providers.test.js:168-177`).
- Strict TDD (RED → GREEN) is mandatory for every new tested behavior: every L1/L2 test is written and confirmed failing before its F-block lands (user request; `add-plan-authoring`).
- `node scripts/build.js` exits 0 and emits no new warning (`AGENTS.md`, Pipeline; `add-framework-injection`, Validation).
- No command, skill, or agent source mentions `json-schema` or `result block`; no `agent-mode` skill, fragment, or fallback names a schema status or field (`cli/tests/agent-mode.test.js:105-115`; `cli/tests/agent-mode-feature.test.js:144-216`).
- `framwork/.codeadd/agent-mode/result.schema.json` is unchanged — v1 contract stays byte-identical across all harnesses and consumers (Decision 1; `cli/tests/agent-mode.test.js:61-84`).
- Subagents for Antigravity keep `name` and `description` only (`model` omitted → Antigravity defaults to `inherit`) until dogfooding defines `flash`/`pro` (Decision 10; `scripts/build.js:2322-2325`).
- Only Gemini models are permitted when running `agy` under a Google subscription (`gemini-4-neon-*`, `gemini-4-carbon-*`, `gemini-4-hydrogen-*`, `gemini-pro-orchestrator-*`); Claude models exposed by `agy models` must never be selected or recommended in the Antigravity guide (Decision 11).
- Never write a raw `.codeadd/commands/` or `.codeadd/skills/` path in product sources; use `{{cmd:NAME}}` / `{{skill:NAME/FILE}}` (`AGENTS.md`, Pipeline; `add--resource-path-convention`).
- Tests run through `scripts/run-tests.js`; any test name removed or renamed carries a `Test-Removed:` commit trailer (`scripts/test-loss-guard.cjs`).
- Do not hand-edit the generated `[//]: # (codeadd-inventory:start)` block in `AGENTS.md` or add counts (`AGENTS.md`, Product Layer).

## Problem

Repo facts re-verified against current `main` (line numbers updated where the card drifted):

1. **Antigravity receives no feature injection** — `framwork/provider-map.json:32` sets `"featureInjection": false`, and `cli/src/providers.js:67` (card cited `:64`; `antigrav` block is lines `58-73`) sets `commandsSubdir: null`. Because `antigrav`, `codex`, and `zcode` share `dir: "framwork/.agents"`, `scripts/build.js:2084,2101` writes baked human fallbacks into `framwork/.agents/skills/<cmd>/SKILL.md`, and `cli/src/injection-core.js:237-240` skips every provider with `commandsSubdir: null`. As a result, enabling `agent-mode` logs a warning (`cli/src/features.js:202-209`) and leaves all 12 commands with human wording on Antigravity.
2. **CLI injection engine assumes flat `commandsSubdir/<name>.md` layout** — both `resolvePlaceholders` (`cli/src/injection-core.js:193-201`) and `resolveResourceTargets` (`cli/src/injection-core.js:223-241`) construct `${base}/${provider.commandsSubdir}/${name}.md`, which cannot address Antigravity's skill layout (`skills/{name}/SKILL.md`).
3. **Latent frontmatter-anchor offset bug breaks `SKILL.md` frontmatter on injection** — `scripts/build.js` computes slot anchor ordinals from command source (no YAML frontmatter), while built command files prepend `---\n...\n---\n` (two `---` lines). Two `agent-mode.interaction` slots (`add-wiki` `ordinal: 1, next: null` and `add-qa-setup` `ordinal: 3, next: null`) bypass `regionByNext` and call `findAnchorLine` from line 0 (`cli/src/injection-core.js:355`), causing `add-wiki` to inject inside the YAML frontmatter block (`---\n<injected>\nname: add-wiki\n...`), which breaks Antigravity's `SKILL.md` frontmatter discovery.
4. **Shared `.agents/` copy order is order-sensitive** — `copyRelease` (`cli/src/release-copy.js:80-88`) copies `p.src` then `p.agentsSrc` per provider inside one loop. If a user installs `--providers antigrav,codex`, `codex`'s `framwork/.agents` copy runs second and overwrites Antigravity's unbaked command-skills with baked fallbacks, causing `captureBaselines` / `reconcileSlots` to fail.
5. **Agent-mode guide is Claude-only and declares Antigravity headless out of scope** — `framwork/.codeadd/agent-mode/README.md` uses `claude -p` throughout (lines `3-6`, `23-24`, `56-77`, `84-105`), says Antigravity cannot receive feature injection (lines `197-199`), explicitly declares `agy -p` out of scope under Google's old terms (lines `201-203`), documents no Antigravity equivalents (`agy -p`, `--conversation <conversation_id>`, `--json-schema` file path, `~/.gemini/antigravity-cli/settings.json`, headless `stderr`/artefact verification, AI Pro/Ultra login, 01/12/2026 terms compliance, Gemini-only lock), and carries no model map for either harness.

## Proposal

Enable full v2 slot injection for Antigravity without touching a single byte of `framwork/.agents/` (keeping `codex` and `zcode` 100% byte-identical), fix the frontmatter-anchor offset and shared-root copy order, and refactor `.codeadd/agent-mode/` into a shared hub (`README.md`, preserving §§1–10 for backward compatibility) backed by two dedicated harness guides (`harnesses/claude-code.md` and `harnesses/antigravity.md`).

Sequencing:
1. **T1 (Registry & Build)** — add `commandsDir: "framwork/.antigravity"` and drop `featureInjection: false` on `antigrav` so `scripts/build.js` emits the 15 unbaked command-skills into `framwork/.antigravity/skills/<cmd>/SKILL.md` (with `.agents/` resource base), leaving `framwork/.agents/` untouched. Run the L3.1 byte-identity gate immediately.
2. **T2 (CLI Injection & Copy)** — add `commandsPattern: 'skills/{name}/SKILL.md'` + `supportsCommandInjection`/`commandRelPath` helpers in `providers.js`; make `copyRelease` two-pass and deduplicated; wire `injection-core.js` (including the leading-frontmatter offset fix) and `features.js`; update frozen slot map and test suites.
3. **T3 (Per-Harness Guides)** — create `harnesses/claude-code.md` and `harnesses/antigravity.md`, refactor `README.md` into the shared hub (keeping §§1–10), add harness pointers to `roles/*.md`, and update `agent-mode.test.js`.
4. **T4 (Docs)** — update `AGENTS.md` (Providers paragraph) and `cli/README.md`.
5. **T5 (VPS Dogfooding & E2E Acceptance)** — confirm `agy -p "/add-plan"` skill expansion first (Decision 9), execute the real `/add-plan` → `/add-build` → `/add-review` bot flow on a test project with `agy -p` + Gemini models + `agent-mode`, and fold any dogfooding adjustments into the delivery.

## Current State

### Artefact Graph & Delivery History (STEP 3.2 & 3.3)

Queried via `NODE_OPTIONS= node scripts/graph.js` on 2026-12-12. Per `add-artefact-graph`, risk grades use `impact --depth 1` (`0` = LOW, `1-2` = MEDIUM, `3+` = HIGH); non-artefact files are labelled `NOT A GRAPH NODE` (invisible to the graph by design).

| Artefact / Path | Layer | Direct callers (`impact --depth 1`) | Risk | Action in this plan |
|---|---|---|---|---|
| `product/feature/agent-mode` | product | 0 (contains 12 `fragments/agent-mode/*.md`) | LOW | Indirect — now reaches `antigrav` via CLI |
| `product/skill/add--agent-interaction` | product | 12 (`fragments/agent-mode/*.md`) | HIGH | Unchanged |
| `product/skill/add--human-interaction` | product | 12 (the 12 base commands) | HIGH | Unchanged |
| `product/command/add-plan`, `add-build`, `add-review` (and 9 sibling `agent-mode` commands) | product | 26, 25, 19+ | HIGH | Source unchanged; Antigravity build/install output changes |
| `product/command/add-help` | product | 0 (reads `agent-mode/README.md` at runtime) | LOW | Unchanged — reads updated hub at answer time |
| `framwork/provider-map.json` | product | NOT A GRAPH NODE (read by `scripts/build.js`, tests) | — | Modify (`providers.antigrav` only) |
| `scripts/build.js` | internal | NOT A GRAPH NODE (top-level `scripts/`) | — | Modify (`commandStrategy.outRoot`, `pruneStaleOutputs`) |
| `cli/src/{providers,release-copy,injection-core,features}.js` | product | NOT A GRAPH NODE | — | Modify (Antigravity command-skill injection & 2-pass copy) |
| `framwork/.codeadd/agent-mode/{README.md,roles/*.md,harnesses/*.md}` | product | NOT A GRAPH NODE (packaged verbatim by `release.yml`) | — | Create `harnesses/*.md`, modify `README.md` & `roles/*.md` |
| `framwork/.codeadd/agent-mode/result.schema.json` | product | NOT A GRAPH NODE | — | Unchanged (byte-identical) |
| `AGENTS.md` | internal | NOT A GRAPH NODE (checked by hand) | — | **Yes, edited** (Providers paragraph only; inventory block untouched) |

**Graph blind spots checked by hand:** `AGENTS.md`, `scripts/build.js`, `cli/src/**`, `cli/tests/**`, `framwork/provider-map.json`, `.github/workflows/release.yml` (`.antigravity` already packaged), and `framwork/.gitignore` (`.antigravity/` already ignored).

**Delivery index (`history` per layer):** `history agent-mode --layer product` and `--layer internal` report no dropped or superseded delivery. `.codeadd/docs/delivered.jsonl` confirms `2026-11-28T192958-PLAN--antigravity-compat` (0083F), `2026-10-09T184411-PLAN--agent-mode-feature` (0038B), and `2026-10-08T193103-PLAN--product-agent-mode-claude-code` (0031B) are all `live`.

### Verified `agy 1.5.30` CLI Surface (VPS, 2026-12-12)

- Flags verified via `agy --help`: `-p`/`--print`, `--output-format <text|json|stream-json>`, `--json-schema <string-or-path>`, `--conversation <id>` (aliases `-r`, `--resume`), `-c`/`--continue` (never use in bots), `--mode <accept-edits|auto|plan>`, `--model <id>`, `--effort <none|low|medium|high|xhigh|max>`, `--settings <json-or-path>`, `--dangerously-skip-permissions` (never default), `--disable-slash-commands` (slash/skill expansion is ON by default in print mode).
- Settings file: `~/.gemini/antigravity-cli/settings.json`.
- Models verified via `agy models`: `gemini-4-neon-{high,xhigh,medium,low}`, `gemini-4-carbon-{high,medium,low}`, `gemini-4-hydrogen-{high,xhigh,medium,low}`, `gemini-pro-orchestrator-neon`, `gemini-pro-orchestrator`, `gemini-pro-orchestrator-argon`. Claude models (`claude-opus-5-5-*`, `claude-sonnet-5-5-*`) also appear in `agy models`, confirming that Decision 11 (Gemini-only) requires explicit `--model` or settings pinning.

## Scope

### Includes

#### T1 — Registry and Build Payload

- **F1** `[product]` — `framwork/provider-map.json`, `cli/tests/build.test.js`, `cli/tests/release-packaging.test.js`: in `providers.antigrav`, remove `"featureInjection": false`, add `"commandsDir": "framwork/.antigravity"`, and append `https://antigravity.google/docs/cli/headless/` and `https://antigravity.google/docs/cli/reference/` to `links`. Preserve `dir: "framwork/.agents"`, `agentsDir: "framwork/.antigravity"`, `commands: "skills/{name}/SKILL.md"`, `skills: "skills/{name}/SKILL.md"`, `agents: "agents/{name}.md"`, and all `capabilities`. Must NOT modify `claude`, `codex`, `cursor`, `opencode`, or `zcode`. Add RED-first registry assertions in `cli/tests/build.test.js` (L1.1) and extend `cli/tests/release-packaging.test.js:45` to check `[p.dir, p.commandsDir, p.agentsDir]` (L1.3).
  - **Produces:** `providers.antigrav.commandsDir = "framwork/.antigravity"`
- **F2** `[internal]` — `scripts/build.js`:
  - Add `outRoot: (provider) => provider.commandsDir || provider.dir` to `commandStrategy` (around line 2131).
  - Update `pruneStaleOutputs` (line 2420) so `commands` resolves `provider.commandsDir || provider.dir`.
  - Update the `bakeSlotFallbacks` comment (line 445) so it names `codex, zcode` (not `antigravity`).
  - Keep `resolveResourcePaths` (reads `provider.dir` → `.agents`) and `AGENT_DIALECTS.antigrav` (`name` + `description` only, `model` omitted → `inherit`, Decision 10) unchanged.
  - **Consumes:** `providers.antigrav.commandsDir = "framwork/.antigravity"` (F1)
  - **Produces:** `framwork/.antigravity/skills/<cmd>/SKILL.md`
- **F2b** `[product]` — `cli/tests/build.test.js`: add L1.2 assertions verifying `framwork/.antigravity/skills/` holds all 15 unbaked command-skills (`Object.keys(map.commands)`) with `---\nname: <cmd>\ndescription: ...\n---`, `.agents/skills/` paths, and empty slot regions, while `framwork/.agents/skills/<cmd>/SKILL.md` stays baked for `codex`/`zcode` and `framwork/.antigravity/agents/` keeps `name` + `description` only. (Written RED before F2 lands; committed as product-layer test coverage once F2 drives it GREEN.)
  - **Consumes:** `framwork/.antigravity/skills/<cmd>/SKILL.md` (F2)

#### T2 — CLI Provider Metadata, Two-Pass Copy, Injection Engine & Feature Warnings

- **F3** `[product]` — `cli/src/providers.js`, `cli/tests/providers.test.js`:
  - In `PROVIDERS.antigrav`, add `commandsPattern: 'skills/{name}/SKILL.md'` while keeping `commandsSubdir: null`, `src: 'framwork/.agents'`, `dest: '.agents'`, `agentsSrc: 'framwork/.antigravity'`, `agentsDest: '.agents'`, `globalDest: null`. Must NOT alter any of the other 5 provider entries (preserving the `providers.test.js:168-177` snapshot).
  - Export `supportsCommandInjection(provider)` (`Boolean(provider.commandsSubdir || provider.commandsPattern)`) and `commandRelPath(provider, name)` (`provider.commandsPattern ? provider.commandsPattern.replace('{name}', name) : provider.commandsSubdir ? `${provider.commandsSubdir}/${name}.md` : null`).
  - Add unit tests in `cli/tests/providers.test.js` covering both helpers across all 6 providers.
  - **Produces:** `supportsCommandInjection and commandRelPath exports in cli/src/providers.js`
- **F4** `[product]` — `cli/src/release-copy.js`, `cli/tests/release-copy.test.js`:
  - Refactor `copyRelease` into two passes: Pass 1 copies `p.src` → `p.dest` for every selected provider; Pass 2 copies `p.agentsSrc` → `agentDest(p)` for every selected provider declaring `agentsSrc`. Deduplicate the returned `written` array (`[...new Set(written)]`).
  - Guarantees `framwork/.antigravity/skills/<cmd>/SKILL.md` (unbaked) always overlays `framwork/.agents/skills/<cmd>/SKILL.md` (baked) regardless of provider order (`['antigrav', 'codex']` vs `['codex', 'antigrav']`), while leaving `['codex']`, `['zcode']`, and `['codex', 'zcode']` baked and untouched.
  - Add unit tests in `cli/tests/release-copy.test.js` covering both provider orders, deduplication, and codex/zcode-only preservation.
  - **Consumes:** `framwork/.antigravity/skills/<cmd>/SKILL.md` (F2)
  - **Produces:** `order-independent unbaked command-skills on disk for antigrav`
- **F5** `[product]` — `cli/src/injection-core.js`, `cli/src/features.js`, `cli/tests/fixtures/slot-membership-map-v2.json`, `cli/tests/{build-injection-points,fragment-placeholders,agent-mode-feature,injection-core,features,modify}.test.js`, `cli/tests/injection-exclusivity.integration.test.js`:
  - In `cli/src/injection-core.js`:
    - Use `supportsCommandInjection` and `commandRelPath` in `resolvePlaceholders` (`{{cmd:NAME}}` → `.agents/skills/<name>/SKILL.md` for `antigrav`) and `resolveResourceTargets` (`kind === 'command'`).
    - Add an optional `{ skipLeadingFrontmatter = false }` fourth parameter to `renderSlotRegion(content, anchor, text, opts)` (default `false` for backward compatibility with direct callers). When `skipLeadingFrontmatter` is `true`, `regionByNext` returns `null`, and `lines[0]?.trim() === '---'` has a matching closing `---`, start `findAnchorLine` after that closing delimiter. In `renderSlots`, pass `{ skipLeadingFrontmatter: slot.resource?.kind === 'command' }` so `add-wiki` and `add-qa-setup` `agent-mode.interaction` slots (`anchor: { text: "---", next: null }`) never inject inside YAML frontmatter, while `kind === 'agent'` (whose source already carried frontmatter) stays unaffected.
  - In `cli/src/features.js`: update `warnUninjectedProviders` to filter by `!supportsCommandInjection(p)` (warns for Codex and ZCode only, silent for Antigravity) and update its JSDoc comment.
  - Update `cli/tests/fixtures/slot-membership-map-v2.json` (`providers.command` adds `"antigrav"`), `build-injection-points.test.js` (uses `supportsCommandInjection`), `fragment-placeholders.test.js` (adds `antigrav` to `CMD_PROVIDERS` and `agentsSrc` to fixture copy), `agent-mode-feature.test.js` (adds `antigrav` to `CMD_PROVIDERS` for L1.1/L1.6/L1.7/L3, narrows `NO_INJECTION` to `codex` + `zcode`, asserts valid YAML frontmatter on every rendered Antigravity `SKILL.md` — keeping line 733's README assertion untouched until F8), `injection-exclusivity.integration.test.js` (adds `antigrav` to `CMD_PROVIDERS` and copies `agentsSrc`), `injection-core.test.js` (frontmatter-offset & Antigravity target tests), `features.test.js` (updates `warnUninjectedProviders` for Antigravity silent + Codex/ZCode warning, with `Test-Removed:` trailer if any test title changes), and `modify.test.js` (adds `framwork/.antigravity/skills/add-new/SKILL.md` to `releaseZip()` and tests feature injection with `antigrav`).
  - **Consumes:** `supportsCommandInjection and commandRelPath exports in cli/src/providers.js` (F3), `order-independent unbaked command-skills on disk for antigrav` (F4)
  - **Produces:** `antigrav command-skill v2 slot injection active and warnUninjectedProviders silent for antigrav`

#### T3 — Per-Harness Agent Mode Guides & Model Maps

- **F6** `[product]` — `framwork/.codeadd/agent-mode/harnesses/claude-code.md` (create):
  - Complete Claude Code harness guide carrying all existing Claude Code call, exit-code check (bash + PowerShell), permissions (`--allowedTools`, `.claude/skills/`, `Bash(node:*)`, `--permission-mode acceptEdits`, never `bypassPermissions` as default), resume (`--resume <session_id>`, never `-c`/`--continue`/newest `.jsonl`), worktree (`build-setup.cjs --worktree`), login note, and the **Claude Code model map** from the intent table marked as **proposal — validate in dogfooding** (Decision 1, 7).
  - Keep `## 1.` (Call a command, exit-code check, permissions) and `## 2.` (Resume a stopped run, worktree) as the top two section headings so `cli/tests/agent-mode.test.js` `L1.10`/`L1.11` (`slice(indexOf('## 1.'), indexOf('## 2.'))`) apply cleanly without structural drift. Must NOT drop any existing Claude Code rule or anchor.
  - **Produces:** `.codeadd/agent-mode/harnesses/claude-code.md`
- **F7** `[product]` — `framwork/.codeadd/agent-mode/harnesses/antigravity.md` (create):
  - Complete Antigravity harness guide covering all Decisions 1, 3, 4, 7, 8, 10, 11:
    - **Google terms compliance (effective 2026-12-01):** unmodified `agy` via `-p` or ACP only; no OAuth token extracted or used outside the runner; one person per account; login via AI Pro or AI Ultra subscription on VPS — never `GEMINI_API_KEY`.
    - **Call a command:** `agy -p "/add-plan <args>" --output-format json --json-schema .codeadd/agent-mode/result.schema.json` (passes file path directly), reading `.structured_output` and `.conversation_id` from the JSON envelope, with `jq` exit-code wrapper.
    - **Resume a stopped run:** `agy -p "<answer>" --conversation <conversation_id> --output-format json --json-schema .codeadd/agent-mode/result.schema.json` (pass `--json-schema` on every call; never `-c`/`--continue`; never guess latest conversation).
    - **Permissions & headless verification:** pre-authorize required permissions in `~/.gemini/antigravity-cli/settings.json` (and scoped `--mode accept-edits`, never `--dangerously-skip-permissions` as default); mandatory post-run check of `stderr` and expected artefacts before accepting `status: "done"` because headless denied actions exit 0 without halting.
    - **Worktree isolation & login:** own git worktree per bot via `build-setup.cjs --worktree` (carries `.codeadd/` and `.agents/`), never switch branches in a shared checkout; `agy login` with AI Pro/Ultra plan (no API key).
    - **Gemini-only model lock & Model Map:** explicit rule that under the Google subscription only Gemini models are used (`gemini-4-neon-*`, `gemini-4-carbon-*`, `gemini-4-hydrogen-*`, `gemini-pro-orchestrator-*`) and Claude models listed by `agy models` must never be used; pass `--model <gemini-id>` or pin in `~/.gemini/antigravity-cli/settings.json`; subagents remain on `inherit` (session model) until dogfooding defines `flash`/`pro`; full role→model table from the intent marked **proposal — validate in dogfooding**.
    - **Out of scope:** ACP (`agy acp`), `/swarm`, Remote Agents, automatic harness selection by the orchestrator, API-key auth, plan switching and quota metering.
  - **Produces:** `.codeadd/agent-mode/harnesses/antigravity.md`
- **F8** `[product]` — `framwork/.codeadd/agent-mode/README.md`, `framwork/.codeadd/agent-mode/roles/chief-engineer.md`, `framwork/.codeadd/agent-mode/roles/product-pm.md`, `cli/README.md`, `cli/tests/agent-mode.test.js`, `cli/tests/agent-mode-feature.test.js`:
  - Refactor `README.md` into the shared hub keeping sections `## 1.` through `## 10.` verbatim in numbering:
    - Intro + `## 1.`: harness selector table linking to `.codeadd/agent-mode/harnesses/claude-code.md` and `.codeadd/agent-mode/harnesses/antigravity.md`, plus the shared `result.schema.json` contract and non-zero exit-code principle (harness-specific flags live in each harness guide — single source of truth).
    - `## 2.`: shared session/conversation-ID resume rules (never `-c`/`--continue`, never newest `.jsonl`, pass schema on every call) and git worktree rules (`build-setup.cjs --worktree`, never switch branches), pointing to each harness guide for the exact flag.
    - `## 5.`: names Claude Code and Antigravity as documented harnesses (`harnesses/claude-code.md`, `harnesses/antigravity.md`), with Codex, OpenCode and other providers consulting their own documentation.
    - `## 7.`: updates supported `agent-mode` injection providers to **Claude Code, Cursor, OpenCode, and Antigravity** (adds `npx codeadd install --providers antigrav --enable-feature agent-mode` example); narrows no-injection providers to **Codex and ZCode**; removes the obsolete lines `201-203` declaring `agy -p` out of scope under Google's old terms.
    - Sections `## 3.`, `## 4.`, `## 6.`, `## 8.`, `## 9.`, `## 10.` stay intact.
  - `roles/chief-engineer.md` and `roles/product-pm.md`: add one sentence directing the agent to follow the harness guide matching its runner (`harnesses/claude-code.md` or `harnesses/antigravity.md`), keeping all existing headings and test anchors unchanged.
  - `cli/README.md`: note that feature injection (including `agent-mode`) applies to Claude Code, Cursor, OpenCode, and Antigravity (Codex and ZCode retain baked fallbacks).
  - `cli/tests/agent-mode.test.js`: point Claude-specific assertions (`L1.8`, `L1.10`, `L1.11`) at `harnesses/claude-code.md` without renaming test titles; extend `L1.4` and `T2.1` to cover `harnesses/*.md`; add dedicated test assertions for `harnesses/antigravity.md` and the updated `README.md` hub.
  - `cli/tests/agent-mode-feature.test.js`: update line 733's README assertion so it expects Codex and ZCode (no longer Antigravity) under no-injection (carry `Test-Removed:` trailer if the test title changes).
  - **Consumes:** `.codeadd/agent-mode/harnesses/claude-code.md` (F6), `.codeadd/agent-mode/harnesses/antigravity.md` (F7), `antigrav command-skill v2 slot injection active and warnUninjectedProviders silent for antigrav` (F5)

#### T4 — Internal Documentation

- **F9** `[internal]` — `AGENTS.md`:
  - Providers paragraph (line 168): document that Antigravity's commands-as-skills build unbaked to `framwork/.antigravity/skills/` (`commandsDir`) for v2 feature injection while installing into `.agents/skills/` alongside codex's shared skills, and its agents build to `framwork/.antigravity/agents/` and install to `.agents/agents/`. Do NOT hand-edit the generated inventory block or add counts.
  - **Consumes:** `framwork/.antigravity/skills/<cmd>/SKILL.md` (F2), `antigrav command-skill v2 slot injection active and warnUninjectedProviders silent for antigrav` (F5)

### Does NOT Include (important!)

- **ACP (`agy acp`), `/swarm`, Remote Agents, and automatic harness selection by the orchestrator** (Decision 4).
- **Agent-mode feature injection for Codex or ZCode** — both keep `featureInjection: false` and `commandsSubdir: null` with byte-identical baked output under `framwork/.agents/` (card Out of Scope; backward compatibility).
- **API-key authentication (`GEMINI_API_KEY`), plan switching, or quota metering** (card Out of Scope; Decision 3).
- **Mapping Antigravity subagent `model` frontmatter to `flash`/`pro`** — `AGENT_DIALECTS.antigrav` stays on `name` + `description` only (`inherit`) until dogfooding determines `flash`/`pro` semantics (Decision 10).
- **Plugin agent injection for Antigravity** — `agentInjection` remains Claude-only, unchanged from `0083F`.
- **Changes to `framwork/.codeadd/agent-mode/result.schema.json`** — v1 schema stays byte-identical across harnesses.
- **Changes to `framwork/.codeadd/commands/add-help.md` or `add-wiki.md`** — both already point to `.codeadd/agent-mode/README.md`, which remains the hub; leaving them untouched preserves byte-identity for all 5 other providers.
- **Adding `antigrav` as a provider in `workbench/provider-map.json`** — not in card 0140F scope; recorded as a follow-up observation in `## agy dogfooding notes`.
- **Global scope (`globalDest`) for Antigravity** — stays `null` (not in card 0140F).
- **Web site copy sync (`web/`)** — handled by `/add-framework--sync` before release (`web/src/data/providers.ts` stays valid without edits because `antigrav.dir` remains `framwork/.agents`).

## Validated Decisions

All 11 decisions from card 0140F are locked. Leftover implementation decisions were resolved per the card's guidance (unattended planning run; no open items):

| Question | Decision | Rationale / Ref |
|---|---|---|
| Decisions 1–11 (per-harness guides, Antigravity `agent-mode` injection, 01/12/2026 terms compliance, out-of-scope list, real VPS E2E done criterion, dogfooding, proposed model map, permissions + `stderr`/artefact check, start-of-dogfooding `/add-plan` check, subagents `inherit`, Gemini-only lock) | Carried verbatim from intent card | `.codeadd/docs/brainstorming/2026-12-12T190000-agent-mode-antigravity-intent.md` (`## Decisões`) |
| How to build unbaked commands for Antigravity without altering `codex` or `zcode`? | Add `commandsDir: "framwork/.antigravity"` on `providers.antigrav` and remove `featureInjection: false`; keep `dir: "framwork/.agents"` | Keeps `framwork/.agents/` 100% byte-identical for `codex`/`zcode`, avoids duplicating all 42 skills into `.antigravity/`, keeps `resolveResourcePaths` base as `.agents` with zero changes, keeps `web-site.test.cjs` F8 green, and reuses `.antigravity` already packaged by `release.yml` and gitignored by `framwork/.gitignore`. Rejected alternatives: (a) full `dir: "framwork/.antigravity"` (duplicates 42 skills + needs `resourceBase` override + breaks `web-site.test.cjs`), (b) unbaking `framwork/.agents` (breaks `codex`/`zcode` backward compatibility) |
| How to represent Antigravity's command-as-skill target in `cli/src/providers.js`? | Keep `commandsSubdir: null` and add `commandsPattern: 'skills/{name}/SKILL.md'` + `supportsCommandInjection` / `commandRelPath` helpers | Antigravity has no flat `commands/` subdir; setting `commandsSubdir: 'skills'` would wrongly resolve `skills/<cmd>.md` and break existing assertions. Other 5 `PROVIDERS` entries stay snapshot-identical (`cli/tests/providers.test.js:168-177`) |
| Should Antigravity receive all v2 command slots or only `agent-mode`? | All v2 command slots (`tdd-pipeline`, `qa-pipeline`, `docs-pruning`, `agent-mode`, and command plugin slots) through the standard `reconcileSlots` engine | `renderSlotRegion` requires empty slot regions in baselines; special-casing only `agent-mode` would require a second renderer and leave `tdd-pipeline`/`qa-pipeline` broken on Antigravity. Using the standard v2 slot engine gives full parity with Claude/Cursor/OpenCode and zero engine forks |
| How to handle co-installation of `antigrav` with `codex` or `zcode`? | Two-pass `copyRelease` (all `p.src` first, then all `p.agentsSrc`) + path deduplication | Guarantees `framwork/.antigravity/skills/<cmd>/SKILL.md` (unbaked) overlays `framwork/.agents/` regardless of `--providers` order (`antigrav,codex` vs `codex,antigrav`). On install/update, `reconcileSlots` immediately renders valid text (fallbacks or active features) into `.agents/skills/<cmd>/SKILL.md`, which remains valid for both providers |
| How to fix the frontmatter `---` anchor offset on `add-wiki` and `add-qa-setup`? | Skip the prepended YAML frontmatter block (`lines[0] === '---'` through closing `---`) in `renderSlotRegion` when `regionByNext` returns `null` | Prevents `agent-mode.interaction` (`anchor: { text: "---", next: null }`) from injecting inside `---\nname: add-wiki\ndescription: ...\n---`, which would break Antigravity `SKILL.md` discovery. Preserves built-file byte-identity for all providers |
| Per-harness guide file layout? | Shared hub `README.md` (keeping §§1–10) + `harnesses/claude-code.md` + `harnesses/antigravity.md` | Zero duplication between hub and harness guides; preserves every existing consumer/command/test entry point (`add-help`, `add-wiki`, `roles/*.md`, `T1.6` §§1–9, `L1.6` §10); packaged automatically by existing `.codeadd/agent-mode` glob in `release.yml` and `copyRelease`. Rejected alternatives: (a) monolithic `README.md` with interleaved Claude/Antigravity blocks (bloats context for single-harness bots and increases drift), (b) deleting `README.md` (breaks existing bots, `add-help`, `add-wiki`, and role files) |
| Touch `result.schema.json`? | No — leave byte-identical | Shared v1 JSON contract stays 100% compatible with existing Claude bots and `L1.2` workbench schema parity. `harnesses/antigravity.md` documents the envelope field mapping (`conversation_id` → `--conversation <conversation_id>`, `.structured_output` → `result.schema.json`) |
| Need a CLI migration for existing v1.11.0 Antigravity installs? | No | `codeadd update` copies the new unbaked `framwork/.antigravity/skills/`, runs `captureBaselines(cwd)`, and runs `applyEnabledFeatures(cwd)` automatically. If a user runs `codeadd features enable agent-mode` before updating, `reconcileSlots` already warns `missing baseline` without corrupting files |

## Consumer Impact (My Shopify, Estanka, TRUNKT)

| Consumer profile | Impact on `codeadd update` to v1.12.0 | Required action |
|---|---|---|
| **Existing Claude Code agent-mode bots** (My Shopify, Estanka, TRUNKT running `claude -p` with `--providers claude --enable-feature agent-mode`) | **Zero breaking changes.** `framwork/.claude/**` and `.codeadd/agent-mode/result.schema.json` are byte-identical to v1.11.0. Existing orchestrator scripts invoking `claude -p --output-format json --json-schema "$(cat .codeadd/agent-mode/result.schema.json)" --resume <session_id>` continue working with no flag, path, or schema changes. | None. Optionally review `.codeadd/agent-mode/harnesses/claude-code.md` for the proposed model map. |
| **Bots reading `.codeadd/agent-mode/README.md` or `roles/*.md`** (PM / Engineer bots across My Shopify, Estanka, TRUNKT) | **Non-breaking structural update.** `README.md` keeps its exact path and section numbering (`## 1.`–`## 10.`). Section 1 now routes each bot to its harness guide (`harnesses/claude-code.md` or `harnesses/antigravity.md`) so Claude and Antigravity bots never mix flags or permission configs. | None for Claude bots (they follow the `harnesses/claude-code.md` link from `README.md` §1 and `roles/*.md`). |
| **Teams adopting Antigravity (`agy -p`)** (e.g., Grok Bot Engineer on VPS or piloting `agy -p` in My Shopify / Estanka / TRUNKT) | **Opt-in capability.** Once `antigrav` is installed with `agent-mode` enabled (`npx codeadd modify --providers <existing>,antigrav --enable-feature agent-mode`), all 12 commands under `.agents/skills/<cmd>/SKILL.md` switch to bot wording. | 1. Ensure `agy` is logged into the AI Pro / AI Ultra plan on the VPS (never `GEMINI_API_KEY`).<br>2. Pre-configure `~/.gemini/antigravity-cli/settings.json` permissions and pin Gemini models (`--model gemini-4-neon-high`, `gemini-4-hydrogen-high`, or `gemini-pro-orchestrator-neon` — never Claude models).<br>3. Add `stderr` + expected-artefact verification in the runner before accepting `status: "done"`. |
| **Mixed-harness repos** (Claude Code and Antigravity bots running on the same repo in parallel) | **Safe with worktree isolation.** Install `--providers claude,antigrav --enable-feature agent-mode`. Each bot runs in its own git worktree (`build-setup.cjs --worktree` carries `.codeadd/`, `.claude/`, and `.agents/`) and resumes only its own `session_id` (Claude) or `conversation_id` (Antigravity). | Keep existing `codeadd-docs` push discipline before handoff (`README.md` §9). Never share a worktree or use `-c`/`--continue`. |
| **Codex / ZCode users** | **Zero impact.** When installed without `antigrav`, `.agents/skills/**`, `.codex/**`, and `.zcode/**` are byte-identical to `main`. If co-installed WITH `antigrav`, `.agents/skills/<cmd>/SKILL.md` is rendered through the v2 slot engine (default off = human fallbacks + `tdd-pipeline`; if `antigrav` is later removed offline via `providers remove`, running `codeadd update` restores baked codex/zcode files). | None. |

## Accepted Trade-offs

| We gain | We give up |
|---|---|
| Full v2 feature/plugin injection for Antigravity with zero byte diff on `framwork/.agents/` (`codex`/`zcode`) | 15 command-skills (~300 KB uncompressed) exist in both `framwork/.agents/skills/` (baked) and `framwork/.antigravity/skills/` (unbaked) inside the release ZIP |
| Single-source-of-truth per-harness guides (`harnesses/claude-code.md`, `harnesses/antigravity.md`) without duplicating flags in `README.md` | A bot reading `README.md` follows one extra file read to its harness guide |
| Valid `SKILL.md` YAML frontmatter on `add-wiki` and `add-qa-setup` via the `renderSlotRegion` frontmatter skip | `add-wiki` and `add-qa-setup` rendered install output moves `agent-mode.interaction` out of the frontmatter block where it had previously landed by accident (built files remain byte-identical) |

## Risks and Mitigations

| Risk | Probability | Mitigation |
|---|---|---|
| Byte regression on `claude`, `codex`, `cursor`, `opencode`, `zcode`, or build sidecars | Low | F1/F2 isolate Antigravity unbaked commands in `framwork/.antigravity/skills/`; **L3.1** compares SHA-256 of every file under those 6 trees and all 3 sidecars against `main` immediately after F2 |
| Co-installing `antigrav` + `codex`/`zcode` in `antigrav,codex` order overwrites unbaked files with baked ones | High without F4 | **F4** two-pass `copyRelease` + **L2.2** tests both orders (`['antigrav','codex']` and `['codex','antigrav']`) |
| `agent-mode.interaction` on `add-wiki` or `add-qa-setup` injects inside YAML frontmatter and breaks Antigravity `SKILL.md` discovery | High without F5 fix | **F5** frontmatter-skip in `renderSlotRegion` + **L2.3** unit test + **L2.5** asserts valid YAML frontmatter on all 12 Antigravity command-skills (both OFF and ON) |
| Headless `agy -p` silently denies a permission and exits 0, causing a bot to accept incomplete work as `done` | High (documented `agy` behavior) | **F7** documents pre-configured `~/.gemini/antigravity-cli/settings.json` + mandatory `stderr` & artefact verification before accepting `done`; **L5.4** verifies on VPS |
| Bot accidentally runs a Claude model inside `agy` (violating Decision 11 — `agy models` exposes `claude-opus-5-5-*` / `claude-sonnet-5-5-*`) | Medium | **F7** documents explicit `--model` Gemini IDs and prohibits Claude models under Google subscription; **L4.2** asserts Gemini-only lock in `harnesses/antigravity.md`; **L5.2** verifies Gemini model in live VPS run |
| `agy -p "/add-plan"` does not expand skills as expected, or `--json-schema` behaves differently with path vs JSON | Low (verified `--help` and live `/add-framework--plan` expansion in `agy 1.5.30`) | **L5.1** start-of-dogfooding gate runs `agy -p "/add-plan"` first before full flow (Decision 9); adjustments land inside the delivery (Decision 6) |
| Existing `agent-mode.test.js` or `features.test.js` test names change and trip `scripts/test-loss-guard.cjs` | Medium | Keep existing test names in `agent-mode.test.js` (`L1.8`, `L1.10`, `L1.11`) unchanged; where a test title must change (`features.test.js` `warnUninjectedProviders` Antigravity test, `agent-mode-feature.test.js` line 733), include explicit `Test-Removed:` commit trailers and verify with **L3.2** |
| Removing `antigrav` while `codex`/`zcode` remains leaves `agent-mode`-rendered text in shared `.agents/skills/<cmd>/SKILL.md` | Low | Documented in Consumer Impact (`codeadd update` restores baked codex/zcode files); `exclusiveFiles` still removes `.agents/agents/*.md` and preserves `.agents/skills/**` (**L2.6**) |
| Proposed model map does not match real latency/quality during dogfooding | Medium | **F6/F7** explicitly mark both model maps as proposal pending dogfooding (Decision 7); **L5.5** validates and updates or confirms in the delivery |

## Impact

| Artefact | Layer | Action | Reason |
|---|---|---|---|
| `framwork/provider-map.json` | product | modify | F1 — remove `featureInjection: false`, add `commandsDir: "framwork/.antigravity"`, add CLI links on `antigrav` |
| `scripts/build.js` | internal | modify | F2 — `commandStrategy.outRoot`, `pruneStaleOutputs` `commandsDir`, comment update |
| `cli/src/providers.js` | product | modify | F3 — `antigrav.commandsPattern`, export `supportsCommandInjection` & `commandRelPath` |
| `cli/src/release-copy.js` | product | modify | F4 — two-pass `copyRelease` and path deduplication |
| `cli/src/injection-core.js` | product | modify | F5 — use `supportsCommandInjection`/`commandRelPath`, fix leading YAML frontmatter offset in `renderSlotRegion` |
| `cli/src/features.js` | product | modify | F5 — `warnUninjectedProviders` uses `!supportsCommandInjection(p)` |
| `framwork/.codeadd/agent-mode/harnesses/claude-code.md` | product | create | F6 — Claude Code harness guide + proposed model map |
| `framwork/.codeadd/agent-mode/harnesses/antigravity.md` | product | create | F7 — Antigravity harness guide + terms + Gemini-only lock + proposed model map |
| `framwork/.codeadd/agent-mode/README.md` | product | modify | F8 — shared hub (§§1–10 preserved), harness selector, Antigravity `agent-mode` enabled |
| `framwork/.codeadd/agent-mode/roles/chief-engineer.md` | product | modify | F8 — add harness-guide pointer |
| `framwork/.codeadd/agent-mode/roles/product-pm.md` | product | modify | F8 — add harness-guide pointer |
| `AGENTS.md` | internal | modify | F9 — **yes, edited** (Providers paragraph only; inventory block untouched) |
| `cli/README.md` | product | modify | F8 — note feature injection includes Antigravity |
| `cli/tests/fixtures/slot-membership-map-v2.json` | product | modify | F5 — `providers.command` adds `"antigrav"` |
| `cli/tests/build.test.js` | product | modify | F1 / L1.1, F2b / L1.2 |
| `cli/tests/release-packaging.test.js` | product | modify | F1 / L1.3 |
| `cli/tests/providers.test.js` | product | modify | F3 / L2.1 |
| `cli/tests/release-copy.test.js` | product | modify | F4 / L2.2 |
| `cli/tests/injection-core.test.js` | product | modify | F5 / L2.3 |
| `cli/tests/build-injection-points.test.js` | product | modify | F5 / L2.4 |
| `cli/tests/fragment-placeholders.test.js` | product | modify | F5 / L2.4 |
| `cli/tests/agent-mode-feature.test.js` | product | modify | F5 / L2.5, L2.7; F8 / L4.3 |
| `cli/tests/injection-exclusivity.integration.test.js` | product | modify | F5 / L2.5, L2.7 |
| `cli/tests/features.test.js` | product | modify | F5 / L2.6 |
| `cli/tests/modify.test.js` | product | modify | F5 / L2.6 |
| `cli/tests/agent-mode.test.js` | product | modify | F8 / L4.1–L4.3 |

---

## Validation Matrix (spec for the build phase)

**Discipline: STRICT TDD (RED first).** Write every L1, L2, and L4 assertion BEFORE its F-block lands and confirm it fails against the current tree — that proves the tests bite. Then implement the F-block to drive it GREEN.

**Expected end-state injection map:**
- **Slots & memberships:** unchanged — **91 slots, 98 memberships** (`cli/tests/fixtures/slot-membership-map-v2.json`; zero slot changes).
- **`providers.command` targets:** expands from 3 (`["claude", "cursor", "opencode"]`) to **4** (`["claude", "cursor", "antigrav", "opencode"]`).
- **`providers.agentInjection` targets:** unchanged — **1** (`["claude"]`).
- **`featureInjection: false` providers in `provider-map.json`:** narrows from 3 to **2** (`["codex", "zcode"]`).
- **Antigravity command-skills receiving `agent-mode`:** all **12** commands (`add-audit`, `add-brainstorm`, `add-build`, `add-diagnose`, `add-done`, `add-hotfix`, `add-new`, `add-plan`, `add-pull-request`, `add-qa-setup`, `add-review`, `add-wiki`) at `.agents/skills/<cmd>/SKILL.md` (42 `agent-mode.*` slots total, 1 member each).

### L1 — Build Side (RED → GREEN)

1. `provider-map.json` → `providers.antigrav.featureInjection` is `undefined`, `commandsDir === "framwork/.antigravity"`, `dir === "framwork/.agents"`, `links` includes `cli/headless` and `cli/reference`; `codex` and `zcode` retain `featureInjection: false`. *RED today: `antigrav.featureInjection` is `false` and `commandsDir` is absent.* (F1)
2. After `node scripts/build.js`: `framwork/.antigravity/skills/` holds all 15 commands (`Object.keys(map.commands)`), each `<cmd>/SKILL.md` starting with `---\nname: <cmd>\ndescription: ...\n---`, containing `.agents/skills/` resolved paths and **empty** `agent-mode.*` slot regions (no fallback text baked); `framwork/.agents/skills/<cmd>/SKILL.md` still holds baked fallback text for `codex`/`zcode`; `framwork/.antigravity/agents/` still holds all 22 agents with `name` + `description` only (no `model:`). *RED today: `framwork/.antigravity/skills/` does not exist.* (F2)
3. `release-packaging.test.js` asserts every provider `dir`, `commandsDir`, and `agentsDir` basename is listed in `.github/workflows/release.yml` (`.antigravity` already present). *RED today: `commandsDir` is not checked.* (F2)

### L2 — CLI & Injection Integration (RED → GREEN)

1. `providers.test.js`: `PROVIDERS.antigrav.commandsPattern === 'skills/{name}/SKILL.md'`, `commandsSubdir === null`; `supportsCommandInjection` returns `true` for `['claude', 'cursor', 'antigrav', 'opencode']` and `false` for `['codex', 'zcode']`; `commandRelPath(PROVIDERS.antigrav, 'add-plan') === 'skills/add-plan/SKILL.md'`; the other 5 `PROVIDERS` entries still deep-equal the `main` snapshot. *RED today: helpers and `commandsPattern` do not exist.* (F3)
2. `release-copy.test.js`: `copyRelease` with `['antigrav', 'codex']` AND `['codex', 'antigrav']` both leave unbaked `.agents/skills/add-plan/SKILL.md` on disk and return deduplicated `written` paths; `['codex']`, `['zcode']`, and `['codex', 'zcode']` keep baked files untouched. *RED today: `['antigrav', 'codex']` ends with baked bytes and duplicate paths.* (F4)
3. `injection-core.test.js`:
   - `resolvePlaceholders('run {{cmd:add-plan}} and {{skill:add--agent-interaction/SKILL.md}}', PROVIDERS.antigrav)` → `'run .agents/skills/add-plan/SKILL.md and .agents/skills/add--agent-interaction/SKILL.md'`. *RED today: `{{cmd:add-plan}}` stays unresolved.*
   - `renderSlotRegion` on a `SKILL.md` starting with `---\nname: add-wiki\ndescription: x\n---\n\nBody\n---\nAfter` with `anchor: { text: "---", ordinal: 1, position: "after", next: null }` inserts after the body `---`, NEVER inside the YAML frontmatter. *RED today: inserts at line 1 inside frontmatter.* (F5)
4. `fragment-placeholders.test.js` P1/P2 and `build-injection-points.test.js`: `antigrav` passes P1 (`resolvePlaceholders` === `build.js` `resolveResourcePaths`) and P2 (zero raw `{{...}}` placeholders on disk with every feature enabled); `slot-membership-map-v2.json` `providers.command` matches `['claude', 'cursor', 'antigrav', 'opencode']`. *RED today: `antigrav` excluded from `CMD_PROVIDERS` and `slot-membership-map-v2.json`.* (F5)
5. `agent-mode-feature.test.js` L1.1/L1.6/L1.7 + YAML frontmatter guard: on `antigrav`, all 12 commands under `.agents/skills/<cmd>/SKILL.md` render fallbacks when `agent-mode` is OFF, render member text (and zero fallback text) when `agent-mode` is ON, and **every** rendered `SKILL.md` (OFF and ON, including `add-wiki` and `add-qa-setup`) matches `/^---\nname: <cmd>\ndescription: .+\n---\n/`. *RED today: `antigrav` receives no injection and `add-wiki` corrupts frontmatter.* (F5)
6. `features.test.js` & `modify.test.js`: `warnUninjectedProviders` is silent for `['claude', 'antigrav']`, warns only `ZCode (Z.ai)` for `['claude', 'antigrav', 'zcode']`, and warns `Codex (OpenAI)` + `ZCode (Z.ai)` for `['codex', 'zcode']`; `applyDesiredState` adding/removing `antigrav` injects cleanly and preserves `exclusiveFiles` behavior (`.agents/agents/*.md` removed, `.agents/skills/**` kept when `codex` remains). *RED today: `warnUninjectedProviders` warns for Antigravity.* (F5)
7. **L2.7 — Combination matrix (`agent-mode-feature.test.js` L3 & `injection-exclusivity.integration.test.js`) extended to `antigrav`:**
   - **All toggle states** (`agent-mode` × `tdd-pipeline` × `qa-pipeline` × `docs-pruning` × plugins) on `.agents/skills/<cmd>/SKILL.md`: every expected section lands once, every unexpected one absent, zero warnings.
   - **Shared-anchor non-collision**: `plan-specs` renders `tdd-pipeline` before `qa-pipeline` deterministically on `antigrav`.
   - **Partial disable**: disabling another feature leaves `agent-mode` byte-identical on `antigrav`.
   - **Order independence**: reversed enable order yields identical final bytes on `antigrav`.
   - **Full round-trip**: enable all, disable all → bytes equal the default pristine render on `antigrav`. *RED today: `antigrav` is not in `CMD_PROVIDERS`.* (F5)

### L3 — Backward Compatibility & Repo Integrity Gate

1. **Byte-identity against `main`:** Build `main` (in a clean worktree) and the branch; assert identical file sets and identical SHA-256 for every file under `framwork/.claude`, `framwork/.agents`, `framwork/.codex`, `framwork/.cursor`, `framwork/.opencode`, `framwork/.zcode`, `framwork/.codeadd/agent-mode/result.schema.json`, and all three sidecars (`framwork/.codeadd/{injection-points,contracts,artefact-graph}.json`). The ONLY new build outputs are `framwork/.antigravity/skills/<15 commands>/SKILL.md`. (F1, F2, F8)
2. **Suite & guard checks:** `node scripts/build.js` exits 0 with no new warning; `npm test` (via `scripts/run-tests.js` default, then `all` including `scripts/tests/web-site.test.cjs`) passes green; `node scripts/test-loss-guard.cjs` exits 0 with explicit `Test-Removed:` trailers on any renamed test; `node scripts/inventory.js` leaves `AGENTS.md`'s inventory block unchanged. (All F-blocks)

### L4 — Guides & Documentation Verification (RED → GREEN)

1. `cli/tests/agent-mode.test.js` (Claude harness + packaging):
   - `harnesses/claude-code.md` passes all preserved `L1.8`, `L1.10`, `L1.11` assertions (`--resume <session_id>`, no `claude -c`, `.jsonl`, `worktree`, `--allowedTools`, `.claude/skills/`, `Bash(node:*)`, no `bypassPermissions` as default, bash + PowerShell exit checks) plus carries the Claude Code model map marked as proposal.
   - `L1.4` verifies every `/add-*` command in `README.md`, `harnesses/claude-code.md`, and `harnesses/antigravity.md` exists in `provider-map.json`.
   - `T2.1` verifies `copyRelease` copies `agent-mode/harnesses/{claude-code,antigravity}.md` byte-for-byte into `.codeadd/agent-mode/harnesses/`. *RED today: `harnesses/` does not exist.* (F6, F7, F8)
2. `cli/tests/agent-mode.test.js` (Antigravity harness):
   - `harnesses/antigravity.md` contains: `agy -p`, `--output-format json`, `--json-schema .codeadd/agent-mode/result.schema.json`, `--conversation <conversation_id>`, never `-c`/`--continue`, `~/.gemini/antigravity-cli/settings.json`, never `--dangerously-skip-permissions` as default, mandatory `stderr` + artefact check before accepting `done` (exits 0 on denied action), `build-setup.cjs --worktree`, AI Pro/Ultra plan login (no `GEMINI_API_KEY`), 01/12/2026 terms compliance (unmodified `agy`, `-p` or ACP, no OAuth token outside runner, one person per account), Gemini-only lock (`Gemini 4 Neon`, `Gemini 4 Carbon`, `Gemini 4 Hydrogen`, `Orchestrator`, explicit prohibition of Claude models), subagents `inherit`, proposed model map marked for dogfooding validation, and out-of-scope note (ACP, `/swarm`, Remote Agents, auto-harness). *RED today: file does not exist.* (F7)
3. `cli/tests/agent-mode.test.js` & `agent-mode-feature.test.js` (Hub & Roles):
   - `README.md` retains `## 1.` through `## 10.`, links `harnesses/claude-code.md` and `harnesses/antigravity.md`, states `agent-mode` works on Claude Code, Cursor, OpenCode, and Antigravity, names only Codex and ZCode as uninjected, and removes the old "out of scope under Google's terms" lines.
   - `roles/chief-engineer.md` and `roles/product-pm.md` point to the per-harness guides while keeping all `T1.1`–`T1.5` and `0081F` assertions green. *RED today: README says Antigravity cannot receive feature injection and `agy -p` is out of scope.* (F8)
4. `AGENTS.md` and `cli/README.md` reflect Antigravity `commandsDir` and feature-injection support; `node scripts/inventory.js` produces zero diff on the inventory block. (F9)

### L5 — Behavioural Acceptance on VPS (Engineer Dogfooding via `agy -p`, Decisions 5, 6, 8, 9, 10, 11)

1. **Start-of-dogfooding gate (Decision 9):** Confirm `agy -p "/add-plan ..."` expands and runs the `/add-plan` skill in headless print mode, and `.agents/agents/*.md` carry `name` + `description` only (`inherit`).
2. **Setup on test project:** Install local build into a separate git test project with `codeadd install --providers antigrav --enable-feature agent-mode`; pre-configure `~/.gemini/antigravity-cli/settings.json`; pin a Gemini model (`--model gemini-4-neon-high` / `gemini-pro-orchestrator-neon` / `gemini-4-hydrogen-high`) and confirm zero Claude model usage.
3. **Full bot flow with resume:** Run `agy -p "/add-plan <id>" --output-format json --json-schema .codeadd/agent-mode/result.schema.json`:
   - Envelope carries `conversation_id` and `structured_output` validating against `result.schema.json`.
   - Questions arrive in one numbered batch with recommendations, zero interactive tool calls, zero continuation offer.
   - On `needs-approval`, resume with `agy -p "recommended" --conversation <conversation_id> --output-format json --json-schema .codeadd/agent-mode/result.schema.json` and confirm continuation in the same conversation to `done`.
   - Continue with `/add-build` and `/add-review` in a dedicated git worktree (`build-setup.cjs --worktree`) and confirm specialized subagents from `.agents/agents/` are dispatched.
4. **Silent-deny guard (Decision 8):** Confirm the runner checks `stderr` and expected artefacts before accepting `status: "done"` (and verify with a negative check that a denied action leaving a missing artefact is rejected even on exit code 0).
5. **Dogfooding adjustments (Decisions 6, 7):** Record findings from building 0140F with `agy` on the VPS in the build ledger; fold any needed framework/guide/model-map adjustments into the delivery with tests.

**RED expectations against the current tree:** L1.1–L1.3, L2.1–L2.7, and L4.1–L4.3 all fail today. Only L3 is a regression guard.
**GREEN = L1–L4 pass after F1–F9; L5 passes on VPS before close-out.**

---

## Execution Order

1. **F1 `[product]` → F2 `[internal]` → F2b `[product]`** — registry, build payload, and build-output assertions first. **Immediately run L3.1** (byte-identity check against `main` on all 5 other providers and all 3 sidecars); any unexpected byte diff stops the build here. *Checkpoint — repo green.*
2. **F3 `[product]` → F4 `[product]` → F5 `[product]`** — F5 consumes F3's helpers and F4's two-pass copy. Run L2.1–L2.7 after F5. *Checkpoint — Antigravity feature injection green across all 12 commands and combination matrix.*
3. **F6 `[product]` → F7 `[product]` → F8 `[product]`** — create both harness guides before refactoring `README.md` so no link is ever dangling. Run L4.1–L4.3 after F8. *Checkpoint — agent-mode guides, `cli/README.md`, and tests green.*
4. **F9 `[internal]`** — update `AGENTS.md`, run full L3.2 (`build.js`, `run-tests.js` default + `all`, `test-loss-guard.cjs`, `inventory.js`). *Checkpoint — full automated suite green.*
5. **L5 (VPS Dogfooding)** — run L5.1 gate first (Decision 9), then L5.2–L5.5 on a test project with `agy -p`; commit any dogfooding adjustment with tests before opening PR.

**Required `Test-Removed:` commit trailers (for `scripts/test-loss-guard.cjs`):**
- In **F5**'s commit (if renamed): `Test-Removed: names Antigravity and ZCode together in the one warning` (from `cli/tests/features.test.js:583`, replaced with Antigravity-silent + Codex/ZCode-warned tests).
- In **F8**'s commit (if renamed): `Test-Removed: the guide says the flag changes nothing on codex, antigravity and zcode, and which result event counts` (from `cli/tests/agent-mode-feature.test.js:733`, updated to Codex and ZCode only alongside the `README.md` update).
- Do NOT rename `L1.8`, `L1.10`, `L1.11` in `cli/tests/agent-mode.test.js` — keep their exact titles pointing at `harnesses/claude-code.md`.

## Reviewer Handoff

For each F-block, the build ledger must record: files touched with F-block ID, validation levels covering it with RED and GREEN evidence, and any departure from this plan (including dogfooding adjustments) with rationale.

Gaps a reviewer must actively hunt:

1. An F-block marked done whose validation level was never confirmed RED before implementation.
2. L3.1 byte-identity check skipped or run without rebuilding `main` — any diff in `framwork/.claude`, `framwork/.agents`, `framwork/.codex`, `framwork/.cursor`, `framwork/.opencode`, `framwork/.zcode`, `result.schema.json`, or the 3 sidecars is a blocker.
3. Co-install ordering bug: installing `--providers antigrav,codex` (antigrav first) must still produce unbaked baselines and injected command-skills (L2.2).
4. YAML frontmatter corruption on `.agents/skills/add-wiki/SKILL.md` or `.agents/skills/add-qa-setup/SKILL.md` after `agent-mode` enable/disable (L2.3, L2.5).
5. Any `agent-mode` prompt, skill, fragment, or fallback naming `json-schema`, `result block`, `needs-approval`, `structured_output`, or `next_step` (Global Constraint; `agent-mode.test.js` L1.5 + `agent-mode-feature.test.js` L1.5).
6. Any Claude model recommended in `harnesses/antigravity.md`, or `--dangerously-skip-permissions` / `bypassPermissions` recommended as default, or `model:` emitted in `framwork/.antigravity/agents/*.md`.
7. Missing `Test-Removed:` trailers tripping `scripts/test-loss-guard.cjs`.

## References

- Intent / Card 0140F: `.codeadd/docs/brainstorming/2026-12-12T190000-agent-mode-antigravity-intent.md` (https://app.notion.com/p/434e0000aeae8195bdcde435a513aad6)
- Prior art: `2026-11-28T192958-PLAN--antigravity-compat` (0083F), `2026-10-09T184411-PLAN--agent-mode-feature` (0038B), `2026-10-08T193103-PLAN--product-agent-mode-claude-code` (0031B)
- Google Antigravity docs: FAQ (`https://antigravity.google/docs/faq/`), CLI headless (`https://antigravity.google/docs/cli/headless/`), CLI reference (`https://antigravity.google/docs/cli/reference/`), models (`https://antigravity.google/docs/models/`), subagents (`https://antigravity.google/docs/subagents/`)

---

## Next Steps

/add-framework--build .codeadd/docs/plans/2026-12-12T185620-PLAN--agent-mode-antigravity.md

## STEP 6 Plan Review

`@plan-review-agent` is not registered as a subagent in `agy` (see `## agy dogfooding notes` #2), so STEP 6 was executed directly against all nine dimensions and plan-specific checks in `workbench/agents/plan-review-agent.md` (single pass, no review file written to disk). All 28 cited existing repository paths, the frozen slot map (`91` slots, `98` memberships, `42` `agent-mode.*` slots), and every `Produces`/`Consumes` edge were verified against disk.

- **Verdict:** `fix-then-ok` (all mechanical; zero missing user decisions)
- **Fixes applied:**
  1. **[Blocker — layer tag mismatch on F2]** Split `cli/tests/build.test.js` and `cli/tests/release-packaging.test.js` (`product`) out of F2 `[internal]` into F1 `[product]` and F2b `[product]` so every F-block touches only files matching its declared layer.
  2. **[Blocker — layer tag mismatch on F9]** Moved `cli/README.md` (`product`) from F9 `[internal]` into F8 `[product]`, leaving F9 purely `AGENTS.md` (`internal`), and corrected its Impact table layer.
  3. **[Attention — execution-order contradiction]** Moved the `cli/tests/agent-mode-feature.test.js:733` README assertion update (and its `Test-Removed:` trailer) from F5 to F8 so F5 stays green before `README.md` is edited.
  4. **[Attention — executability on F5 & F6]** Specified `{ skipLeadingFrontmatter = false }` on `renderSlotRegion` (passed `true` for `slot.resource?.kind === 'command'` in `renderSlots`) so agents are unaffected; specified keeping `## 1.` and `## 2.` headings in `harnesses/claude-code.md` so `L1.10`/`L1.11` pass verbatim; normalized verbatim `Produces`/`Consumes` strings across F2, F3, F4, F5, F9.

## Plan Changelog

| Date | Change |
|---|---|
| 2026-12-12 | STEP 6 review (`fix-then-ok`, self-reviewed against `workbench/agents/plan-review-agent.md` because `@plan-review-agent` is unavailable in `agy`): split `cli/tests/` out of F2 into F1/F2b (`[product]`); moved `cli/README.md` from F9 to F8 (`[product]`); moved `agent-mode-feature.test.js:733` assertion and trailer from F5 to F8; pinned `skipLeadingFrontmatter` API in F5, `## 1.`/`## 2.` headings in F6, and exact `Produces`/`Consumes` strings. |
| 2026-12-12 | Initial draft created via unattended `/add-framework--plan` run in `agy -p` (Gemini 4 Neon High). |

---

## agy dogfooding notes

Friction and observations recorded while running `/add-framework--plan` inside `agy 1.5.30` (`agy -p`, Gemini 4 Neon High) on the VPS:

1. **Slash-command skill expansion works in `agy -p`, but auto-injected `<SKILL>` content was truncated.** Invoking `/add-framework--plan` automatically expanded `.agents/skills/add-framework--plan/SKILL.md` into `<ADDITIONAL_METADATA>`, confirming Decision 9's default skill expansion in print mode. However, the last 673 bytes of `SKILL.md` were cut off (`<truncated 673 bytes>`), forcing an extra `read_file` call on lines 310–516 to read STEP 7 and `## Rules`. Long commands/skills injected in `agy -p` may similarly lose tail rules unless the agent reads the full file or stays within the metadata injection budget.
2. **Internal workbench subagents are not discoverable in `agy` (`agy agents` returned empty).** `workbench/provider-map.json` currently targets only `claude`, `opencode`, and `codex` — not `antigrav` — so `.agents/agents/` does not exist in this repository. Only built-in subagents (`self`, `research`, `image-generator`) were exposed via `invoke_subagent`; neither `@framework-discovery-agent` (STEP 1.3) nor `@plan-review-agent` (STEP 6) could be dispatched as named subagents and both had to be executed directly against `workbench/agents/*.md`. *(Note: user projects installed with `--providers antigrav` DO receive the 22 product subagents under `.agents/agents/` via `0083F`; this gap is specific to the internal `workbench/` build and is worth a separate small internal follow-up if the team wants to run internal `/add-framework--*` commands with full subagent dispatch in `agy`.)*
3. **Claude models appear in `agy models` on the Google subscription.** Running `agy models` listed `claude-opus-5-5-{low,medium,high}` and `claude-sonnet-5-5-{low,medium,high}` alongside the Gemini 4 Neon/Carbon/Hydrogen/Orchestrator models. Decision 11 (Gemini-only) is therefore NOT enforced automatically by `agy` — bots must pin a Gemini `--model` or configure it in `~/.gemini/antigravity-cli/settings.json`.
4. **Large tool outputs truncate mid-stream.** Multi-query shell commands (`scripts/graph.js` loops and wide `grep` calls) truncated their middle sections into `.system_generated/steps/<N>/output.txt`, requiring narrower targeted queries to inspect full results cleanly.
5. **Permissions and workspace access worked cleanly.** Read-only shell commands (`node`, `grep`, `ls`, `agy --help`, `agy models`, `agy agents`), `docs-branch.cjs prepare`, and `write_file` into `.codeadd/docs/plans/` (inside the gitignored `codeadd-docs` worktree) all succeeded without interactive permission prompts or silent denials.
6. **Minor repo-side doc drift spotted (not `agy`-specific).** `add-framework--plan/SKILL.md` STEP 1.1 still cites single-dash paths `framwork/.codeadd/skills/add-ecosystem/SKILL.md` and `add-resource-path-convention/SKILL.md`, whereas the files on disk use double-dash (`add--ecosystem`, `add--resource-path-convention`).
